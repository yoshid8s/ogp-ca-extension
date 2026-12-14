'use strict';

async function fetchCoaOriginalForSharing(target) {
  const url = new URL(target.imageUrl);

  if (
    ![
      COA_LOCAL_ORIGIN,
      COA_PRODUCTION_ORIGIN
    ].includes(url.origin) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('Unsupported original image URL');
  }

  const match = url.pathname.match(
    /^\/images\/works\/hillside-notes\/(hillside-notes-(?:0[1-9]|1[0-4]))\.jpg$/
  );

  if (
    !match ||
    target.filename !== `${match[1]}.jpg`
  ) {
    throw new Error('Unsupported original image');
  }

  const response = await fetch(url.href, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(
      `Original image fetch returned HTTP ${response.status}`
    );
  }

  const contentType = (
    response.headers.get('content-type') || ''
  ).split(';')[0].trim().toLowerCase();

  if (contentType !== 'image/jpeg') {
    await response.body?.cancel();
    throw new Error('Expected original JPEG image');
  }

  const declaredLength =
    response.headers.get('content-length');

  if (
    declaredLength !== null &&
    Number(declaredLength) > COA_MAX_IMAGE_BYTES
  ) {
    await response.body?.cancel();
    throw new Error('Original image exceeds size limit');
  }

  if (!response.body) {
    throw new Error('Original image body unavailable');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > COA_MAX_IMAGE_BYTES) {
        throw new Error('Original image exceeds size limit');
      }

      chunks.push(value);
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // Preserve the original error.
    }

    throw error;
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    throw new Error('Empty original image');
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const digest = await crypto.subtle.digest(
    'SHA-256',
    bytes
  );

  const sha256 = Array.from(
    new Uint8Array(digest)
  ).map(
    byte => byte.toString(16).padStart(2, '0')
  ).join('');

  return {
    imageUrl: url.href,
    filename: target.filename,
    contentType,
    size: total,
    sha256,
    buffer: bytes.buffer
  };
}

const COA_SHARE_MAX_BYTES = 5 * 1024 * 1024;
const COA_SHARE_TTL_MS = 5 * 60 * 1000;

function coaFacebookShareKey(tabId) {
  if (!Number.isInteger(tabId) || tabId < 0) {
    throw new Error('Invalid Facebook tab ID');
  }

  return `coa-facebook-share:${tabId}`;
}

async function storeCoaFacebookShare(tabId, original) {
  if (
    !(original.buffer instanceof ArrayBuffer) ||
    original.buffer.byteLength === 0 ||
    original.buffer.byteLength > COA_SHARE_MAX_BYTES ||
    original.size !== original.buffer.byteLength
  ) {
    throw new Error('Unsupported sharing image size');
  }

  const key = coaFacebookShareKey(tabId);

  await chrome.storage.session.set({
    [key]: {
      filename: original.filename,
      contentType: original.contentType,
      size: original.size,
      sha256: original.sha256,
      base64: encodeCoaImageBuffer(original.buffer),
      expiresAt: Date.now() + COA_SHARE_TTL_MS
    }
  });
}

async function removeCoaFacebookShare(tabId) {
  await chrome.storage.session.remove(
    coaFacebookShareKey(tabId)
  );
}

async function cleanupExpiredCoaFacebookShares() {
  const records = await chrome.storage.session.get(null);
  const now = Date.now();

  const expiredKeys = Object.entries(records)
    .filter(([key, record]) =>
      key.startsWith('coa-facebook-share:') &&
      (
        !Number.isFinite(record?.expiresAt) ||
        record.expiresAt <= now
      )
    )
    .map(([key]) => key);

  if (expiredKeys.length > 0) {
    await chrome.storage.session.remove(expiredKeys);
  }
}

chrome.tabs.onRemoved.addListener(tabId => {
  removeCoaFacebookShare(tabId).catch(error => {
    console.error(
      '[COA] Sharing cleanup failed:',
      error.message
    );
  });
});

const coaShareClaims = new Set();

async function claimCoaFacebookShare(sender) {
  if (
    sender.id !== chrome.runtime.id ||
    sender.origin !== COA_FACEBOOK_ORIGIN ||
    sender.frameId !== 0 ||
    !Number.isInteger(sender.tab?.id) ||
    !sender.url ||
    new URL(sender.url).origin !== COA_FACEBOOK_ORIGIN
  ) {
    throw new Error('Unauthorized sharing request');
  }

  const tabId = sender.tab.id;
  const key = coaFacebookShareKey(tabId);

  if (coaShareClaims.has(key)) {
    return null;
  }

  coaShareClaims.add(key);

  try {
    const records = await chrome.storage.session.get(key);
    const record = records[key];

    if (!record) {
      return null;
    }

    if (
      !Number.isFinite(record.expiresAt) ||
      record.expiresAt <= Date.now()
    ) {
      await removeCoaFacebookShare(tabId);
      return null;
    }

    if (
      record.contentType !== 'image/jpeg' ||
      !/^hillside-notes-(?:0[1-9]|1[0-4])\.jpg$/.test(
        record.filename
      ) ||
      !Number.isSafeInteger(record.size) ||
      record.size <= 0 ||
      record.size > COA_SHARE_MAX_BYTES ||
      typeof record.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(record.sha256) ||
      typeof record.base64 !== 'string' ||
      record.base64.length !==
        4 * Math.ceil(record.size / 3)
    ) {
      await removeCoaFacebookShare(tabId);
      throw new Error('Invalid sharing image record');
    }

    await removeCoaFacebookShare(tabId);

    return record;
  } finally {
    coaShareClaims.delete(key);
  }
}

chrome.runtime.onMessage.addListener(
  (message, sender, sendResponse) => {
    if (message?.type !== 'COA_CLAIM_FACEBOOK_SHARE') {
      return;
    }

    claimCoaFacebookShare(sender)
      .then(record => {
        sendResponse({
          ok: true,
          record
        });
      })
      .catch(error => {
        sendResponse({
          ok: false,
          error: error.message
        });
      });

    return true;
  }
);
