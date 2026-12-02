(function () {
  'use strict';

  const API_URL =
    'http://127.0.0.1:8791/api/verify-c2pa';

  const MAX_IMAGE_BYTES = 19 * 1024 * 1024;

  async function calculateSha256(buffer) {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      buffer
    );

    return Array.from(
      new Uint8Array(digest),
      byte => byte.toString(16).padStart(2, '0')
    ).join('');
  }

  async function inspect(buffer) {
    if (location.origin !== 'http://localhost:4324') {
      throw new Error('Unsupported verification origin');
    }

    if (!(buffer instanceof ArrayBuffer)) {
      throw new Error('Invalid image buffer');
    }

    if (
      buffer.byteLength === 0 ||
      buffer.byteLength > MAX_IMAGE_BYTES
    ) {
      throw new Error('Unsupported image size');
    }

    const inputSha256 = await calculateSha256(buffer);

    const form = new FormData();

    form.append(
      'image',
      new Blob([buffer], {
        type: 'application/octet-stream'
      }),
      'selected-image.bin'
    );

    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'X-COA-Request': '1'
      },
      body: form,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(45000)
    });

    if (!response.ok) {
      throw new Error(
        `C2PA API returned HTTP ${response.status}`
      );
    }

    const result = await response.json();

    if (
      result.success !== true ||
      !result.c2pa ||
      !result.image
    ) {
      throw new Error('Invalid C2PA API response');
    }

    const apiSha256 = result.image.sha256;

    if (
      typeof apiSha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(apiSha256)
    ) {
      throw new Error('Invalid API image digest');
    }

    const sameInput =
      inputSha256 === apiSha256 &&
      buffer.byteLength === result.image.size_bytes;

    return {
      status: 'Completed',
      inspection: result.c2pa,
      image: result.image,
      inputIdentity: {
        status: sameInput ? 'Matched' : 'Mismatch',
        inputSha256,
        apiSha256,
        inputSize: buffer.byteLength,
        apiSize: result.image.size_bytes
      }
    };
  }

  globalThis.COAC2PA = Object.freeze({
    inspect
  });

})();
