(async function () {
  'use strict';

  const LOG = '[COA Provenance]';

  // Initial PoC: restrict automatic verification
  // to the local demonstration environment.
  if (location.origin !== 'http://localhost:4324') {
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

  async function verifyImageTarget(target) {
    const result = {
      selector: target.cssSelector,
      imageUrl: null,
      expectedIntegrity: target.integrity,
      actualIntegrity: null,
      status: 'Not Checked'
    };

    try {
      const elements = document.querySelectorAll(
        target.cssSelector
      );

      if (elements.length !== 1) {
        throw new Error(
          `Expected one element, found ${elements.length}`
        );
      }

      const image = elements[0];

      if (!(image instanceof HTMLImageElement)) {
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

      const source = image.currentSrc || image.src;

      if (!source) {
        throw new Error('Image source not available');
      }

      result.imageUrl = resolveSameOriginUrl(
        source,
        document.baseURI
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

  async function verifySelectedImage(imageUrl) {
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
    const integrity = await verifyImageTarget(match.target);

    if (
      integrity.imageUrl &&
      integrity.imageUrl !== selectedUrl
    ) {
      throw new Error('Selected image source changed');
    }

    return {
      publication: {
        pageUrl: pageUrl.href,
        casUrl: match.casUrl,
        caId: match.caId,
        issuer: match.issuer,
        headline: match.headline,
        discovery: 'Detected',
        signatureVerification: 'Not Performed'
      },
      image: integrity,
      c2pa: {
        status: 'Not Checked'
      },
      durableCredentials: {
        status: 'Not Checked'
      }
    };
  }

  chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {
      if (message.type !== 'COA_VERIFY_IMAGE') {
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

  await discoverProvenance();

})();
