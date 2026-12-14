(function () {
  'use strict';

  const API_URL =
    'http://127.0.0.1:8791/api/rediscover';

  const MAX_IMAGE_BYTES = 19 * 1024 * 1024;

  const TIMEOUT_MS = 120000;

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

  async function rediscover(buffer) {

    if (location.origin !== 'http://localhost:4324') {
      throw new Error('Unsupported rediscovery origin');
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
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });

    if (!response.ok) {
      throw new Error(
        `Rediscovery API returned HTTP ${response.status}`
      );
    }

    const result = await response.json();

    return validateResult(buffer, result);
  }

  async function validateResult(buffer, result) {
    if (
      !(buffer instanceof ArrayBuffer) ||
      buffer.byteLength === 0 ||
      buffer.byteLength > MAX_IMAGE_BYTES
    ) {
      throw new Error('Unsupported image buffer');
    }

    const inputSha256 = await calculateSha256(buffer);

    if (
      !result ||
      result.success !== true ||
      !result.image ||
      !result.rediscovery ||
      !result.rediscovery.publication_rediscovery ||
      !result.rediscovery.original_verification
    ) {
      throw new Error('Invalid Rediscovery API response');
    }

    const apiSha256 = result.image.sha256;
    const apiSize = result.image.size_bytes;

    if (
      typeof apiSha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(apiSha256)
    ) {
      throw new Error('Invalid API image digest');
    }

    if (
      !Number.isSafeInteger(apiSize) ||
      apiSize <= 0
    ) {
      throw new Error('Invalid API image size');
    }

    const sameInput =
      inputSha256 === apiSha256 &&
      buffer.byteLength === apiSize;

    return {
      status: sameInput
        ? 'Completed'
        : 'Input Mismatch',

      rediscovery: sameInput
        ? result.rediscovery
        : null,

      image: result.image,

      inputIdentity: {
        status: sameInput ? 'Matched' : 'Mismatch',
        inputSha256,
        apiSha256,
        inputSize: buffer.byteLength,
        apiSize
      }
    };
  }

  globalThis.COARediscovery = Object.freeze({
    rediscover,
    validateResult
  });

})();
