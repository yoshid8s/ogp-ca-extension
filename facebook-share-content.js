'use strict';

(async () => {
  if (
    location.origin !== 'https://www.facebook.com' ||
    window !== window.top
  ) {
    return;
  }

  if (globalThis.coaFacebookShareInitialized) {
    return;
  }

  globalThis.coaFacebookShareInitialized = true;

  let observer;
  let timeoutId;

  function cleanup() {
    observer?.disconnect();
    clearTimeout(timeoutId);
  }

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'COA_CLAIM_FACEBOOK_SHARE'
    });

    if (!response?.ok) {
      throw new Error(
        response?.error || 'Sharing request failed'
      );
    }

    const record = response.record;

    if (!record) {
      return;
    }

    if (
      !Number.isFinite(record.expiresAt) ||
      record.expiresAt <= Date.now() ||
      record.contentType !== 'image/jpeg' ||
      !/^hillside-notes-(?:0[1-9]|1[0-4])\.jpg$/.test(
        record.filename
      ) ||
      !Number.isSafeInteger(record.size) ||
      record.size <= 0 ||
      record.size > 5 * 1024 * 1024 ||
      typeof record.base64 !== 'string' ||
      record.base64.length !==
        4 * Math.ceil(record.size / 3)
    ) {
      throw new Error('Invalid sharing image record');
    }

    const bytes = Uint8Array.from(
      atob(record.base64),
      char => char.charCodeAt(0)
    );

    const digest = await crypto.subtle.digest(
      'SHA-256',
      bytes
    );

    const sha256 = Array.from(
      new Uint8Array(digest)
    ).map(
      byte => byte.toString(16).padStart(2, '0')
    ).join('');

    if (
      bytes.byteLength !== record.size ||
      sha256 !== record.sha256
    ) {
      throw new Error('Sharing image integrity mismatch');
    }

    const file = new File(
      [bytes],
      record.filename,
      { type: record.contentType }
    );

    console.log('[COA] Sharing image verified', {
      filename: file.name,
      size: file.size,
      sha256
    });

    let attached = false;

    function attachWhenReady() {
      if (attached) return;

      if (Date.now() >= record.expiresAt) {
        cleanup();
        return;
      }

      const inputs = [
        ...document.querySelectorAll(
          '[role="dialog"] input[type="file"]'
        )
      ].filter(el => {
        const dialog = el.closest('[role="dialog"]');

        return (
          el.isConnected &&
          !el.disabled &&
          el.accept.includes('image/') &&
          el.multiple &&
          el.files?.length === 0 &&
          dialog?.getClientRects().length > 0
        );
      });

      if (inputs.length !== 1) {
        return;
      }

      const target = inputs[0];

      if (!window.confirm(
        `Attach ${file.name} to this Facebook post?`
      )) {
        cleanup();
        return;
      }

      if (
        !target.isConnected ||
        target.disabled ||
        target.files?.length !== 0 ||
        Date.now() >= record.expiresAt
      ) {
        cleanup();
        return;
      }

      attached = true;
      cleanup();

      const transfer = new DataTransfer();
      transfer.items.add(file);

      target.files = transfer.files;

      target.dispatchEvent(
        new Event('change', { bubbles: true })
      );

      console.log('[COA] Image attachment dispatched', {
        filename: file.name,
        size: file.size,
        sha256
      });
    }

    observer = new MutationObserver(() => {
      try {
        attachWhenReady();
      } catch (error) {
        cleanup();
        console.error(
          '[COA] Image attachment failed:',
          error.message
        );
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'accept',
        'disabled',
        'multiple',
        'role',
        'style',
        'class',
        'hidden'
      ]
    });

    timeoutId = setTimeout(() => {
      cleanup();

      console.warn(
        '[COA] Facebook image sharing expired'
      );
    }, Math.max(0, record.expiresAt - Date.now()));

    console.log(
      '[COA] Waiting for Facebook photo composer'
    );

    attachWhenReady();

  } catch (error) {
    cleanup();

    console.error(
      '[COA] Facebook image sharing failed:',
      error.message
    );
  }
})();
