'use strict';

const COA_LOCAL_ORIGIN = 'http://localhost:4324';
const COA_PRODUCTION_ORIGIN = 'https://mayumirui.com';
const COA_FACEBOOK_ORIGIN = 'https://www.facebook.com';

const COA_LOCAL_API = 'http://127.0.0.1:8791';
const COA_CLOUDFLARE_API =
  'https://coa-provenance-worker.yh-inc.workers.dev';

const COA_MAX_IMAGE_BYTES = 19 * 1024 * 1024;

function resolveCoaApi(origin, operation) {
  if (!['verify-c2pa', 'rediscover'].includes(operation)) {
    throw new Error('Unsupported COA operation');
  }

  if (origin === COA_LOCAL_ORIGIN) {
    return {
      url: `${COA_LOCAL_API}/api/${operation}`,
      credentials: 'omit'
    };
  }

  if (
    origin === COA_PRODUCTION_ORIGIN ||
    (
      origin === COA_FACEBOOK_ORIGIN &&
      operation === 'rediscover'
    )
  ) {
    return {
      url: `${COA_CLOUDFLARE_API}/api/${operation}`,
      credentials: 'include'
    };
  }

  throw new Error('Unsupported COA request origin');
}

async function requestCoaApi(origin, operation, buffer) {
  const config = resolveCoaApi(origin, operation);

  if (
    !(buffer instanceof ArrayBuffer) ||
    buffer.byteLength === 0 ||
    buffer.byteLength > COA_MAX_IMAGE_BYTES
  ) {
    throw new Error('Unsupported image buffer');
  }

  const form = new FormData();

  form.append(
    'image',
    new Blob([buffer], {
      type: 'application/octet-stream'
    }),
    'selected-image.bin'
  );

  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      'X-COA-Request': '1'
    },
    body: form,
    cache: 'no-store',
    credentials: config.credentials,
    redirect: 'error',
    signal: AbortSignal.timeout(
      operation === 'rediscover' ? 120000 : 45000
    )
  });

  if (!response.ok) {
    throw new Error(
      `COA API returned HTTP ${response.status}`
    );
  }

  const contentType =
    response.headers.get('content-type') || '';

  if (!/^application\/json(?:;|$)/i.test(contentType)) {
    throw new Error('Unexpected COA API response type');
  }

  return await response.json();
}

async function fetchCoaFacebookImage(imageUrl) {
  const url = new URL(imageUrl);

  if (
    url.protocol !== 'https:' ||
    !url.hostname.endsWith('.fbcdn.net') ||
    url.port ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new Error('Unsupported Facebook image URL');
  }

  const response = await fetch(url.href, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(
      `Image fetch returned HTTP ${response.status}`
    );
  }

  const contentType = (
    response.headers.get('content-type') || ''
  ).split(';')[0].trim().toLowerCase();

  if (![
    'image/jpeg',
    'image/png',
    'image/webp'
  ].includes(contentType)) {
    await response.body?.cancel();
    throw new Error('Unsupported image content type');
  }

  const declaredLength =
    response.headers.get('content-length');

  if (
    declaredLength !== null &&
    Number(declaredLength) > COA_MAX_IMAGE_BYTES
  ) {
    await response.body?.cancel();
    throw new Error('Image exceeds size limit');
  }

  if (!response.body) {
    throw new Error('Image response body unavailable');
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
        throw new Error('Image exceeds size limit');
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
    throw new Error('Empty image response');
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    imageUrl: url.href,
    contentType,
    buffer: bytes.buffer
  };
}

function encodeCoaImageBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunks = [];

  for (let i = 0; i < bytes.length; i += 32768) {
    chunks.push(
      String.fromCharCode(
        ...bytes.subarray(i, i + 32768)
      )
    );
  }

  return btoa(chunks.join(''));
}
