(async function () {
  'use strict';

  const LOG = '[COA Provenance]';

  const IS_LOCAL =
    location.origin === 'http://localhost:4324';

  const IS_PRODUCTION =
    location.origin === 'https://mayumirui.com';

  const IS_FACEBOOK =
    location.origin === 'https://www.facebook.com';

  if (!IS_LOCAL && !IS_PRODUCTION && !IS_FACEBOOK) {
    return;
  }

  function decodeJwtPayload(jwt) {
    const parts = jwt.split('.');

    if (parts.length !== 3) {
      throw new Error('Invalid JWT format');
    }

    const base64 = parts[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const padded = base64.padEnd(
      Math.ceil(base64.length / 4) * 4,
      '='
    );

    const bytes = Uint8Array.from(
      atob(padded),
      c => c.charCodeAt(0)
    );

    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    );
  }

  function resolveSameOriginUrl(value, base) {
    const url = new URL(value, base);

    if (url.origin !== location.origin) {
      throw new Error('Cross-origin resource is not supported');
    }

    if (url.username || url.password) {
      throw new Error('URL credentials are not supported');
    }

    return url.href;
  }

  async function fetchResource(url) {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${url}`);
    }

    return response;
  }

  async function calculateIntegrity(buffer) {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      buffer
    );

    const binary = Array.from(
      new Uint8Array(digest),
      byte => String.fromCharCode(byte)
    ).join('');

    return `sha256-${btoa(binary)}`;
  }

  async function inspectC2PA(buffer) {
    try {
      return await COAC2PA.inspect(buffer);
    } catch (error) {
      console.error(LOG, 'C2PA inspection failed', error.message);

      return {
        status: 'Error',
        error: error.message,
        inputIdentity: {
          status: 'Not Checked'
        }
      };
    }
  }

  async function verifyImageTarget(
    target,
    pageDocument = document,
    baseUrl = document.baseURI,
    retainBuffer = false
  ) {
    const result = {
      selector: target.cssSelector,
      imageUrl: null,
      expectedIntegrity: target.integrity,
      actualIntegrity: null,
      status: 'Not Checked'
    };

    try {
      const elements = pageDocument.querySelectorAll(
        target.cssSelector
      );

      if (elements.length !== 1) {
        throw new Error(
          `Expected one element, found ${elements.length}`
        );
      }

      const image = elements[0];

      if (image.tagName !== 'IMG') {
        throw new Error('Target is not an IMG element');
      }

      if (
        image.hasAttribute('srcset') ||
        image.closest('picture')
      ) {
        throw new Error(
          'Responsive images are not supported in this PoC'
        );
      }

      const source =
        image.currentSrc || image.getAttribute('src');

      if (!source) {
        throw new Error('Image source not available');
      }

      result.imageUrl = resolveSameOriginUrl(
        source,
        baseUrl
      );

      if (
        typeof target.integrity !== 'string' ||
        !/^sha256-[A-Za-z0-9+/]{43}=$/.test(
          target.integrity
        )
      ) {
        throw new Error('Unsupported integrity format');
      }

      const response = await fetchResource(result.imageUrl);
      const buffer = await response.arrayBuffer();

      result.actualIntegrity =
        await calculateIntegrity(buffer);

      if (retainBuffer) {
        result.buffer = buffer;
      }

      result.status =
        result.actualIntegrity === result.expectedIntegrity
          ? 'Integrity Matched'
          : 'Integrity Mismatch';

    } catch (error) {
      result.status = 'Error';
      result.error = error.message;
    }

    return result;
  }

  async function inspectCas(casUrl) {
    const response = await fetchResource(casUrl);
    const cas = await response.json();

    if (!Array.isArray(cas)) {
      throw new Error('Unsupported CAS format');
    }

    for (const jwt of cas) {
      const payload = decodeJwtPayload(jwt);
      const subject = payload.credentialSubject || {};

      const allowedUrls = Array.isArray(payload.allowedUrl)
        ? payload.allowedUrl
        : [payload.allowedUrl];

      const pageUrl = new URL(location.href);
      pageUrl.search = '';
      pageUrl.hash = '';

      if (!allowedUrls.includes(pageUrl.href)) {
        console.warn(LOG, 'CA allowedUrl mismatch');
        continue;
      }

      const targets = Array.isArray(payload.target)
        ? payload.target
        : [];

      const imageTargets = targets.filter(
        target =>
          target.type === 'ExternalResourceTargetIntegrity'
      );

      console.log(LOG, 'CA detected', {
        casUrl,
        caId: subject.id,
        issuer: payload.issuer,
        signatureVerification: 'Not Performed',
        imageTargetCount: imageTargets.length
      });

      const results = [];

      for (const target of imageTargets) {
        results.push(await verifyImageTarget(target));
      }

      console.table(results);

      const matched = results.filter(
        result => result.status === 'Integrity Matched'
      ).length;

      console.log(
        LOG,
        `Image integrity: ${matched}/${results.length} matched`
      );
    }
  }

  async function discoverProvenance() {
    const scripts = document.querySelectorAll(
      'script[type="application/cas+json"][src]'
    );

    if (!scripts.length) {
      console.log(LOG, 'No standard CAS script found');
      return;
    }

    console.log(LOG, `CAS scripts detected: ${scripts.length}`);

    for (const script of scripts) {
      try {
        const casUrl = resolveSameOriginUrl(
          script.src,
          document.baseURI
        );

        await inspectCas(casUrl);

      } catch (error) {
        console.error(LOG, error.message);
      }
    }
  }

  function discoverPublicationReference() {
    const publications = document.querySelectorAll(
      'meta[property="og:op:publication"]'
    );

    const selectors = document.querySelectorAll(
      'meta[property="og:op:selector"]'
    );

    if (!publications.length && !selectors.length) {
      return null;
    }

    if (
      publications.length !== 1 ||
      selectors.length !== 1
    ) {
      throw new Error(
        'Invalid Extended OGP publication reference'
      );
    }

    const publication =
      publications[0].getAttribute('content')?.trim();

    const selector =
      selectors[0].getAttribute('content')?.trim();

    if (!publication || !selector) {
      throw new Error('Incomplete publication reference');
    }

    const publicationUrl = new URL(
      resolveSameOriginUrl(publication, document.baseURI)
    );

    if (
      !/^\/projects\/[a-z0-9-]+\/$/.test(
        publicationUrl.pathname
      ) ||
      publicationUrl.search ||
      publicationUrl.hash
    ) {
      throw new Error('Unsupported publication URL');
    }

    if (!/^#op-image-[A-Za-z0-9_-]+$/.test(selector)) {
      throw new Error('Unsupported publication selector');
    }

    return {
      publicationUrl: publicationUrl.href,
      selector
    };
  }

  async function fetchPublicationDocument(publicationUrl) {
    const response = await fetchResource(publicationUrl);

    const contentType =
      response.headers.get('content-type') || '';

    if (!/^text\/html(?:;|$)/i.test(contentType)) {
      throw new Error('Publication is not an HTML document');
    }

    const html = await response.text();

    // Template contents remain inert and are never
    // inserted into the displayed page.
    const template = document.createElement('template');
    template.innerHTML = html;

    const publicationDocument = template.content;

    if (publicationDocument.querySelector('base[href]')) {
      throw new Error('Publication base URL is not supported');
    }

    return publicationDocument;
  }

  async function verifyReferencedPublication(
    imageUrl,
    reference
  ) {
    const selectedUrl = resolveSameOriginUrl(
      imageUrl,
      document.baseURI
    );

    const { publicationUrl, selector } = reference;

    const publicationDocument =
      await fetchPublicationDocument(publicationUrl);

    const scripts = publicationDocument.querySelectorAll(
      'script[type="application/cas+json"][src]'
    );

    if (!scripts.length) {
      throw new Error('No CAS found at original publication');
    }

    const matches = [];

    for (const script of scripts) {
      const casUrl = resolveSameOriginUrl(
        script.getAttribute('src'),
        publicationUrl
      );

      const response = await fetchResource(casUrl);
      const cas = await response.json();

      if (!Array.isArray(cas)) {
        throw new Error('Unsupported CAS format');
      }

      for (const jwt of cas) {
        const payload = decodeJwtPayload(jwt);
        const subject = payload.credentialSubject || {};

        const allowedUrls = Array.isArray(payload.allowedUrl)
          ? payload.allowedUrl
          : [payload.allowedUrl];

        if (!allowedUrls.includes(publicationUrl)) {
          continue;
        }

        const targets = Array.isArray(payload.target)
          ? payload.target
          : [];

        for (const target of targets) {
          if (
            target.type !== 'ExternalResourceTargetIntegrity' ||
            target.cssSelector !== selector
          ) {
            continue;
          }

          matches.push({
            casUrl,
            caId: subject.id,
            issuer: payload.issuer,
            headline: subject.headline,
            target
          });
        }
      }
    }

    if (matches.length !== 1) {
      throw new Error(
        `Expected one referenced CA image target, found ${matches.length}`
      );
    }

    const match = matches[0];

    const originalIntegrity = await verifyImageTarget(
      match.target,
      publicationDocument,
      publicationUrl
    );

    if (originalIntegrity.status === 'Error') {
      throw new Error(
        originalIntegrity.error || 'Original image verification failed'
      );
    }

    const response = await fetchResource(selectedUrl);

    const sharedBuffer = await response.arrayBuffer();

    const sharedIntegrity = await calculateIntegrity(
      sharedBuffer
    );

    const c2pa = await inspectC2PA(sharedBuffer);

    const expectedIntegrity = match.target.integrity;

    const originalMatched =
      originalIntegrity.actualIntegrity === expectedIntegrity;

    const sharedMatched =
      sharedIntegrity === expectedIntegrity;

    const imagesMatched =
      sharedIntegrity === originalIntegrity.actualIntegrity;

    const matched =
      originalMatched && sharedMatched && imagesMatched;

    return {
      publication: {
        pageUrl: publicationUrl,
        casUrl: match.casUrl,
        caId: match.caId,
        issuer: match.issuer,
        headline: match.headline,
        discovery: 'Detected',
        discoveryMethod: 'Extended OGP',
        signatureVerification: 'Not Performed'
      },
      image: {
        selector,
        imageUrl: selectedUrl,
        originalImageUrl: originalIntegrity.imageUrl,
        expectedIntegrity,
        actualIntegrity: sharedIntegrity,
        originalIntegrity: originalIntegrity.actualIntegrity,
        originalMatched,
        sharedMatched,
        imagesMatched,
        status: matched
          ? 'Integrity Matched'
          : 'Integrity Mismatch'
      },
      c2pa,
      durableCredentials: {
        status: 'Not Checked'
      }
    };
  }

  // Rediscovery does not require a CA on the current page.

  async function fetchRediscoveryImage(imageUrl) {
    const selectedUrl = resolveSameOriginUrl(
      imageUrl,
      document.baseURI
    );

    const url = new URL(selectedUrl);

    if (url.search || url.hash) {
      throw new Error('Unsupported rediscovery image URL');
    }

    const MAX_IMAGE_BYTES = 19 * 1024 * 1024;

    const response = await fetchResource(selectedUrl);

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

    const declaredLength = response.headers.get(
      'content-length'
    );

    if (
      declaredLength !== null &&
      Number(declaredLength) > MAX_IMAGE_BYTES
    ) {
      await response.body?.cancel();
      throw new Error('Image exceeds rediscovery size limit');
    }

    if (!response.body) {
      throw new Error('Image response body is unavailable');
    }

    const reader = response.body.getReader();

    const chunks = [];
    let total = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        total += value.byteLength;

        if (total > MAX_IMAGE_BYTES) {
          throw new Error(
            'Image exceeds rediscovery size limit'
          );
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
      imageUrl: selectedUrl,
      contentType,
      buffer: bytes.buffer
    };
  }

  async function rediscoverSelectedImage(imageUrl) {
    const selected = await fetchRediscoveryImage(
      imageUrl
    );

    const result = await COARediscovery.rediscover(
      selected.buffer
    );

    return {
      ...result,
      selectedImage: {
        imageUrl: selected.imageUrl,
        contentType: selected.contentType,
        buffer: selected.buffer
      }
    };
  }

  async function verifySelectedImage(imageUrl) {
    const reference = discoverPublicationReference();

    if (reference) {
      return verifyReferencedPublication(
        imageUrl,
        reference
      );
    }

    const selectedUrl = resolveSameOriginUrl(
      imageUrl,
      document.baseURI
    );

    const pageUrl = new URL(location.href);
    pageUrl.search = '';
    pageUrl.hash = '';

    const scripts = document.querySelectorAll(
      'script[type="application/cas+json"][src]'
    );

    const matches = [];

    for (const script of scripts) {
      const casUrl = resolveSameOriginUrl(
        script.src,
        document.baseURI
      );

      const response = await fetchResource(casUrl);
      const cas = await response.json();

      if (!Array.isArray(cas)) {
        throw new Error('Unsupported CAS format');
      }

      for (const jwt of cas) {
        const payload = decodeJwtPayload(jwt);
        const subject = payload.credentialSubject || {};

        const allowedUrls = Array.isArray(payload.allowedUrl)
          ? payload.allowedUrl
          : [payload.allowedUrl];

        if (!allowedUrls.includes(pageUrl.href)) {
          continue;
        }

        const targets = Array.isArray(payload.target)
          ? payload.target
          : [];

        for (const target of targets) {
          if (
            target.type !== 'ExternalResourceTargetIntegrity'
          ) {
            continue;
          }

          const elements = document.querySelectorAll(
            target.cssSelector
          );

          if (elements.length !== 1) continue;

          const image = elements[0];

          if (!(image instanceof HTMLImageElement)) {
            continue;
          }

          const source = image.currentSrc || image.src;

          if (!source) continue;

          if (new URL(source, document.baseURI).href !== selectedUrl) {
            continue;
          }

          matches.push({
            casUrl,
            caId: subject.id,
            issuer: payload.issuer,
            headline: subject.headline,
            target
          });
        }
      }
    }

    if (matches.length !== 1) {
      throw new Error(
        `Expected one CA image target, found ${matches.length}`
      );
    }

    const match = matches[0];
    const integrity = await verifyImageTarget(
      match.target,
      document,
      document.baseURI,
      true
    );

    if (
      integrity.imageUrl &&
      integrity.imageUrl !== selectedUrl
    ) {
      throw new Error('Selected image source changed');
    }

    const buffer = integrity.buffer;

    delete integrity.buffer;

    const c2pa = buffer
      ? await inspectC2PA(buffer)
      : { status: 'Not Checked' };

    return {
      publication: {
        pageUrl: pageUrl.href,
        casUrl: match.casUrl,
        caId: match.caId,
        issuer: match.issuer,
        headline: match.headline,
        discovery: 'Detected',
        discoveryMethod: 'Direct Discovery',
        signatureVerification: 'Not Performed'
      },
      image: integrity,
      c2pa,
      durableCredentials: {
        status: 'Not Checked'
      }
    };
  }

  async function handleFacebookRediscovery(message) {
    if (message.error) {
      throw new Error(message.error);
    }

    const selected = message.selectedImage;
    const MAX_IMAGE_BYTES = 19 * 1024 * 1024;

    if (
      !selected ||
      typeof selected.base64 !== 'string' ||
      selected.base64.length === 0 ||
      selected.base64.length >
        Math.ceil(MAX_IMAGE_BYTES / 3) * 4
    ) {
      throw new Error('Invalid selected image data');
    }

    if (![
      'image/jpeg',
      'image/png',
      'image/webp'
    ].includes(selected.contentType)) {
      throw new Error('Unsupported image content type');
    }

    const binary = atob(selected.base64);

    if (
      binary.length === 0 ||
      binary.length > MAX_IMAGE_BYTES
    ) {
      throw new Error('Unsupported image size');
    }

    const bytes = Uint8Array.from(
      binary,
      char => char.charCodeAt(0)
    );

    const result = await COARediscovery.validateResult(
      bytes.buffer,
      message.result
    );

    if (result.inputIdentity.status !== 'Matched') {
      throw new Error('API input identity mismatch');
    }

    COAProvenanceUI.showRediscovery({
      ...result,
      selectedImage: {
        imageUrl: selected.imageUrl,
        contentType: selected.contentType,
        buffer: bytes.buffer
      }
    });
  }

  chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {
      if (message.type === 'COA_PING') {
        if (sender.id !== chrome.runtime.id) {
          return;
        }

        sendResponse({
          ok: true,
          ready: true,
          origin: location.origin
        });

        return;
      }

      if (
        message.type === 'COA_FACEBOOK_REDISCOVERY_RESULT'
      ) {
        if (
          sender.id !== chrome.runtime.id ||
          !IS_FACEBOOK ||
          message.pageUrl !== location.href
        ) {
          return;
        }

        handleFacebookRediscovery(message)
          .then(() => {
            sendResponse({ ok: true });
          })
          .catch(error => {
            console.error(
              LOG,
              'Facebook rediscovery failed',
              error.message
            );

            COAProvenanceUI.showRediscovery(
              null,
              error.message
            );

            sendResponse({
              ok: false,
              error: error.message
            });
          });

        return true;
      }

      if (message.type === 'COA_REDISCOVER_IMAGE') {
        if (sender.id !== chrome.runtime.id) {
          return;
        }

        console.log(LOG, 'Rediscovery started', {
          imageUrl: message.imageUrl,
          pageUrl: message.pageUrl
        });

        rediscoverSelectedImage(message.imageUrl)
          .then(result => {
            COAProvenanceUI.showRediscovery(result);

            const safeResult = {
              ...result,
              selectedImage: {
                imageUrl: result.selectedImage.imageUrl,
                contentType: result.selectedImage.contentType
              }
            };

            console.log(
              LOG,
              'Selected image rediscovery',
              safeResult
            );

            sendResponse({
              ok: true,
              result: safeResult
            });
          })
          .catch(error => {
            console.error(
              LOG,
              'Rediscovery failed',
              error.message
            );

            COAProvenanceUI.showRediscovery(
              null,
              error.message
            );

            sendResponse({
              ok: false,
              error: error.message
            });
          });

        return true;
      }

      if (
        message.type !== 'COA_VERIFY_IMAGE' ||
        (!IS_LOCAL && !IS_PRODUCTION)
      ) {
        return;
      }

      if (sender.id !== chrome.runtime.id) {
        return;
      }

      console.log(LOG, 'Selected image', {
        imageUrl: message.imageUrl,
        pageUrl: message.pageUrl
      });

      verifySelectedImage(message.imageUrl)
        .then(result => {
          console.log(LOG, 'Selected image verification', result);
          COAProvenanceUI.show(result);
          sendResponse({ ok: true, result });
        })
        .catch(error => {
          console.error(LOG, error.message);
          COAProvenanceUI.show(null, error.message);
          sendResponse({
            ok: false,
            error: error.message
          });
        });

      return true;
    }
  );

  if (IS_LOCAL) {
    await discoverProvenance();
  }

})();
