(function () {
  'use strict';

  function show(
    result,
    error = null,
    mode = 'direct'
  ) {
    document.getElementById('coa-provenance-panel')?.remove();

    const host = document.createElement('div');
    host.id = 'coa-provenance-panel';

    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');

    style.textContent = `
      :host {
        all: initial;
        position: fixed;
        top: 20px;
        right: 20px;
        z-index: 2147483647;
        width: 390px;
        max-width: calc(100vw - 40px);
        font-family: Arial, sans-serif;
        color: #202124;
      }

      * {
        box-sizing: border-box;
      }

      .panel {
        background: #fff;
        border: 1px solid #dadce0;
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0,0,0,.22);
        overflow: hidden;
        max-height: calc(100vh - 40px);
        overflow-y: auto;
        font-size: 13px;
        line-height: 1.5;
      }

      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 16px;
        background: #0b1f4d;
        color: white;
        font-size: 17px;
        font-weight: 600;
      }

      .close {
        background: transparent;
        color: white;
        border: 0;
        font-size: 24px;
        cursor: pointer;
        line-height: 1;
      }

      .body {
        padding: 16px;
      }

      .headline {
        font-size: 16px;
        font-weight: 600;
        margin-bottom: 12px;
      }

      .section {
        border-top: 1px solid #e5e7eb;
        padding: 12px 0;
      }

      .section-title {
        font-size: 13px;
        font-weight: 700;
        margin-bottom: 8px;
      }

      .row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 12px;
        padding: 4px 0;
      }

      .value {
        text-align: right;
        overflow-wrap: anywhere;
        min-width: 0;
      }

      .matched {
        color: #137333;
        font-weight: 600;
      }

      .detected {
        color: #1967d2;
        font-weight: 600;
      }

      .unchecked {
        color: #777;
      }

      .warning {
        color: #b06000;
        font-weight: 600;
      }

      .detail-note {
        font-size: 11px;
        color: #666;
        margin-top: 6px;
      }

      .publication-link {
        display: block;
        margin-top: 10px;
        padding: 9px 12px;
        border: 1px solid #dadce0;
        border-radius: 6px;
        color: #1967d2;
        font-size: 12px;
        font-weight: 600;
        text-align: center;
        text-decoration: none;
      }

      .publication-link:hover {
        background: #f1f5fd;
        border-color: #1967d2;
      }

      .publication-link:focus-visible {
        outline: 2px solid #1967d2;
        outline-offset: 2px;
      }

      .publication-url {
        margin-top: 6px;
        font-size: 11px;
        color: #666;
        overflow-wrap: anywhere;
      }

      .failed {
        color: #b3261e;
        font-weight: 600;
      }

      .comparisons {
        background: #f7f8fa;
        border-radius: 6px;
        padding: 8px 10px;
        margin: 8px 0;
        font-size: 12px;
      }

      .note {
        border-top: 1px solid #e5e7eb;
        padding-top: 12px;
        font-size: 11px;
        color: #666;
      }
    `;

    shadow.appendChild(style);

    function element(tag, className, text) {
      const el = document.createElement(tag);

      if (className) el.className = className;
      if (text != null) el.textContent = String(text);

      return el;
    }

    const panel = element('div', 'panel');

    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Content Provenance');

    const header = element('div', 'header');

    header.appendChild(
      element('span', '', 'Content Provenance')
    );

    const close = element('button', 'close', '×');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => host.remove());

    header.appendChild(close);
    panel.appendChild(header);

    const body = element('div', 'body');

    function section(title) {
      const el = element('div', 'section');

      el.appendChild(
        element('div', 'section-title', title)
      );

      body.appendChild(el);
      return el;
    }

    function row(parent, label, value, status = '') {
      const el = element('div', 'row');

      el.appendChild(element('span', '', label));

      el.appendChild(
        element('span', `value ${status}`, value)
      );

      parent.appendChild(el);
    }

    function statusRow(parent, label, value) {
      const key = String(
        value ?? 'not-checked'
      ).toLowerCase();

      const labels = {
        'detected': 'Detected',
        'valid': 'Valid',
        'invalid': 'Invalid',
        'matched': 'Matched',
        'mismatch': 'Mismatch',
        'trusted': 'Trusted',
        'untrusted': 'Untrusted',
        'not-found': 'Not Found',
        'remote-not-fetched': 'Remote Not Fetched',
        'not-checked': 'Not Checked',
        'not checked': 'Not Checked',
        'not-established': 'Not Established',
        'unsupported': 'Unsupported',
        'error': 'Error',
        'completed': 'Completed',
        'rediscovered': 'Rediscovered',
        'found': 'Found',
        'integrity-matched': 'Integrity Matched',
        'integrity-mismatch': 'Integrity Mismatch',
        'not-performed': 'Not Performed',
        'unavailable': 'Unavailable',
        'not-detected': 'Not Detected',
        'input mismatch': 'Input Mismatch',
        'registry-error': 'Registry Error',
        'invalid-record': 'Invalid Record',
        'unregistered-id-detected': 'Unregistered ID Detected'
      };

      let style = 'unchecked';

      if ([
        'valid',
        'matched',
        'trusted',
        'integrity-matched'
      ].includes(key)) {
        style = 'matched';
      } else if ([
        'detected',
        'rediscovered',
        'found'
      ].includes(key)) {
        style = 'detected';
      } else if (
        [
          'invalid',
          'mismatch',
          'error',
          'integrity-mismatch',
          'input mismatch',
          'registry-error',
          'invalid-record'
        ].includes(key)
      ) {
        style = 'failed';
      } else if (
        [
          'untrusted',
          'unsupported',
          'remote-not-fetched',
          'unavailable',
          'unregistered-id-detected'
        ].includes(key)
      ) {
        style = 'warning';
      }

      row(
        parent,
        label,
        labels[key] || String(value ?? 'Not Checked'),
        style
      );
    }

    async function renderDetectionPreview(
      parent,
      selectedImage,
      imageInfo,
      detections
    ) {
      const preview = element('div', '');
      preview.style.marginTop = '12px';

      const heading = element(
        'div',
        'section-title',
        'Detection Region Preview'
      );

      preview.appendChild(heading);
      parent.appendChild(preview);

      const buffer = selectedImage?.buffer;

      if (!(buffer instanceof ArrayBuffer)) {
        preview.appendChild(
          element('div', 'detail-note', 'Preview unavailable.')
        );
        return;
      }

      let bitmap;

      try {
        bitmap = await createImageBitmap(
          new Blob([buffer], {
            type: selectedImage.contentType
          }),
          {
            imageOrientation: 'from-image'
          }
        );

        if (!host.isConnected) return;

        const width = bitmap.width;
        const height = bitmap.height;

        const coordinatesMatched =
          width === imageInfo?.width &&
          height === imageInfo?.height &&
          imageInfo?.original_orientation === 1;

        const scale = Math.min(
          1,
          1000 / Math.max(width, height)
        );

        const canvas = element('canvas', '');

        canvas.width = Math.max(
          1,
          Math.round(width * scale)
        );

        canvas.height = Math.max(
          1,
          Math.round(height * scale)
        );

        canvas.style.display = 'block';
        canvas.style.width = '100%';
        canvas.style.height = 'auto';
        canvas.style.maxHeight = '320px';
        canvas.style.objectFit = 'contain';
        canvas.style.background = '#f7f8fa';
        canvas.style.borderRadius = '6px';

        canvas.setAttribute('role', 'img');
        canvas.setAttribute(
          'aria-label',
          'Selected image and watermark detection regions'
        );

        const ctx = canvas.getContext('2d');

        if (!ctx) {
          throw new Error('Canvas unavailable');
        }

        ctx.drawImage(
          bitmap,
          0,
          0,
          canvas.width,
          canvas.height
        );

        preview.appendChild(canvas);

        if (!coordinatesMatched) {
          preview.appendChild(
            element(
              'div',
              'detail-note',
              'Detection overlays are unavailable because ' +
              'the image coordinate system has not been verified.'
            )
          );
          return;
        }

        const sx = canvas.width / width;
        const sy = canvas.height / height;

        const lineWidth = Math.max(
          2,
          Math.min(canvas.width, canvas.height) / 100
        );

        const colors = {
          whole: '#1967d2',
          region: '#e88a16'
        };

        const drawnRoles = new Set();

        for (const item of detections) {
          const color = colors[item.role];

          if (
            !color ||
            !Array.isArray(item.box) ||
            item.box.length !== 4 ||
            !item.box.every(Number.isSafeInteger)
          ) {
            continue;
          }

          const [x1, y1, x2, y2] = item.box;

          if (
            x1 < 0 ||
            y1 < 0 ||
            x2 > width ||
            y2 > height ||
            x2 <= x1 ||
            y2 <= y1
          ) {
            continue;
          }

          const left = x1 * sx;
          const top = y1 * sy;
          const right = x2 * sx;
          const bottom = y2 * sy;

          const inset = lineWidth / 2;

          ctx.strokeStyle = color;
          ctx.lineWidth = lineWidth;

          ctx.strokeRect(
            left + inset,
            top + inset,
            Math.max(0, right - left - lineWidth),
            Math.max(0, bottom - top - lineWidth)
          );

          drawnRoles.add(item.role);
        }

        const legend = element('div', '');

        legend.style.display = 'flex';
        legend.style.flexWrap = 'wrap';
        legend.style.gap = '12px';
        legend.style.marginTop = '8px';
        legend.style.fontSize = '11px';

        for (const role of ['whole', 'region']) {
          if (!drawnRoles.has(role)) continue;

          const entry = element('span', '');

          entry.style.display = 'inline-flex';
          entry.style.alignItems = 'center';
          entry.style.gap = '5px';

          const marker = element('span', '');

          marker.style.display = 'inline-block';
          marker.style.width = '12px';
          marker.style.height = '12px';
          marker.style.border =
            '2px solid ' + colors[role];

          entry.appendChild(marker);

          entry.appendChild(
            element(
              'span',
              '',
              role === 'whole'
                ? 'Whole Image ID'
                : 'Region ID'
            )
          );

          legend.appendChild(entry);
        }

        if (drawnRoles.size > 0) {
          preview.appendChild(legend);
        }

        preview.appendChild(
          element(
            'div',
            'detail-note',
            drawnRoles.size > 0
              ? 'Boxes indicate successful detection search areas, ' +
                'not verified content boundaries.'
              : 'No registered detection region is available.'
          )
        );

      } catch (error) {
        console.warn(
          '[COA] Detection preview failed',
          error.message
        );

        preview.appendChild(
          element('div', 'detail-note', 'Preview unavailable.')
        );

      } finally {
        bitmap?.close();
      }
    }

    function renderRediscovery(result) {
      const identity = result.inputIdentity || {};

      const sameInput = identity.status === 'Matched';

      // Suppress provenance results when input identity
      // has not been established.
      const data = sameInput
        ? result.rediscovery || {}
        : {};

      const rediscovery =
        data.publication_rediscovery || {};

      const publication =
        rediscovery.status === 'rediscovered'
          ? rediscovery.publication || {}
          : {};

      const original =
        data.original_verification || {};

      const cross = original.cross_scheme || {};
      const trust = original.trust || {};

      body.appendChild(
        element(
          'div',
          'headline',
          publication.title || 'Publication Rediscovery'
        )
      );

      body.appendChild(
        element(
          'div',
          'detail-note',
          window.location.origin === 'http://localhost:4324'
            ? 'Rediscovery — Local PoC'
            : 'Rediscovery — Cloudflare PoC'
        )
      );

      const request = section('Selected Image');

      statusRow(
        request,
        'API Processing',
        result.status
      );

      statusRow(
        request,
        'Browser / API Input Identity',
        identity.status
      );

      if (!sameInput) {
        request.appendChild(
          element(
            'div',
            'detail-note',
            'Input identity has not been established. ' +
            'Rediscovery results cannot be attributed ' +
            'to the selected image.'
          )
        );

        return;
      }

      const discovery = section('Publication Rediscovery');

      statusRow(
        discovery,
        'Original Publication',
        rediscovery.status
      );

      const methods = {
        'full-image': 'Full Image',
        'spatial-search': 'Spatial Search',
        'bounded-spatial-search': 'Bounded Spatial Search'
      };

      row(
        discovery,
        'Discovery Method',
        methods[publication.discovery_method] ||
          publication.discovery_method ||
          'Not Established'
      );

      row(
        discovery,
        'Asset ID',
        publication.asset_id || '-'
      );

      const isLocalPublication =
        window.location.origin === 'http://localhost:4324';

      const isPublicPublication =
        window.location.origin === 'https://mayumirui.com' ||
        window.location.origin === 'https://www.facebook.com';

      if (
        sameInput &&
        rediscovery.status === 'rediscovered' &&
        publication.page_url ===
          'https://mayumirui.com/projects/hillside-notes/' &&
        (isLocalPublication || isPublicPublication)
      ) {
        discovery.appendChild(
          element(
            'div',
            'publication-url',
            publication.page_url
          )
        );

        const link = element(
          'a',
          'publication-link',
          isLocalPublication
            ? 'Open Original Publication (Local PoC) ↗'
            : 'Open Original Publication ↗'
        );

        const publicationUrl = new URL(
          isLocalPublication
            ? 'http://localhost:4324/projects/hillside-notes/'
            : 'https://mayumirui.com/projects/hillside-notes/'
        );

        const assetId = publication.asset_id;

        if (
          typeof assetId === 'string' &&
          /^hillside-notes-(?:0[1-9]|1[0-4])$/.test(assetId)
        ) {
          publicationUrl.hash = `op-image-${assetId}`;
        }

        link.href = publicationUrl.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';

        discovery.appendChild(link);

        discovery.appendChild(
          element(
            'div',
            'detail-note',
            (isLocalPublication
              ? 'Opens the local PoC publication in a new tab. '
              : 'Opens the original publication in a new tab. ') +
            'Rediscovery does not establish publisher trust.'
          )
        );
      }

      const durable = section('Durable Content Credentials');

      const detectedIds = Array.isArray(
        data.detected_durable_ids
      )
        ? [...new Set(
            data.detected_durable_ids.filter(
              id => typeof id === 'string' &&
                /^2\*[01]{68}$/.test(id)
            )
          )]
        : [];

      const detectedSet = new Set(detectedIds);
      const detections = [];

      function addDetection(id, role, method, box) {
        if (!detectedSet.has(id)) return;

        if (detections.some(item => item.id === id)) {
          return;
        }

        detections.push({
          id,
          role,
          method,
          box
        });
      }

      // Primary registered ID used for rediscovery.
      if (
        rediscovery.status === 'rediscovered' &&
        data.registry_lookup?.status === 'found' &&
        data.registry_lookup?.durable_id ===
          publication.detected_durable_id &&
        ['whole', 'region'].includes(
          publication.registered_role
        )
      ) {
        addDetection(
          publication.detected_durable_id,
          publication.registered_role,
          publication.discovery_method,
          publication.input_box
        );
      }

      // Additional region IDs detected using registry guidance.
      const regions = Array.isArray(
        data.region_detection?.regions
      )
        ? data.region_detection.regions
        : [];

      for (const region of regions) {
        if (
          region.status === 'detected' &&
          region.detected_durable_id ===
            region.expected_durable_id
        ) {
          addDetection(
            region.detected_durable_id,
            'region',
            'registry-guided',
            region.input_box
          );
        }
      }

      // Preserve detected IDs whose registered role
      // has not been established.
      for (const id of detectedIds) {
        addDetection(
          id,
          'unknown',
          'not-established',
          null
        );
      }

      const wholeDetected = detections.some(
        item => item.role === 'whole'
      );

      const regionDetected = detections.some(
        item => item.role === 'region'
      );

      const fullStatus = data.watermark_detection?.status;
      const spatialStatus = data.spatial_search?.status;

      let detectionStatus = 'not-checked';

      if (
        detectedIds.length > 0 ||
        fullStatus === 'detected' ||
        spatialStatus === 'detected'
      ) {
        detectionStatus = 'detected';
      } else if (
        spatialStatus === 'unregistered-id-detected'
      ) {
        detectionStatus = 'unregistered-id-detected';
      } else if (
        [fullStatus, spatialStatus].some(
          status => [
            'error',
            'registry-error'
          ].includes(status)
        )
      ) {
        detectionStatus = 'error';
      } else if (
        fullStatus === 'not-detected' &&
        spatialStatus === 'not-detected'
      ) {
        detectionStatus = 'not-detected';
      } else {
        detectionStatus = 'not-established';
      }

      statusRow(
        durable,
        'Watermark Detection',
        detectionStatus
      );

      statusRow(
        durable,
        'Whole Image ID',
        wholeDetected ? 'detected' : 'not-established'
      );

      statusRow(
        durable,
        'Region ID',
        regionDetected ? 'detected' : 'not-established'
      );

      statusRow(
        durable,
        'Registry Resolution',
        data.registry_lookup?.status
      );

      row(
        durable,
        'Detected Durable IDs',
        detectedIds.length
      );

      const scopes = {
        'full-input-detection': 'Full Input Detection',
        'input-region': 'Input Region'
      };

      row(
        durable,
        'Association Scope',
        scopes[publication.association_scope] ||
          'Not Established'
      );

      void renderDetectionPreview(
        durable,
        result.selectedImage,
        data.watermark_detection?.image,
        detections
      );

      const detectionMethods = {
        'full-image': 'Full Image Detection',
        'registry-guided': 'Registry-Guided Detection',
        'spatial-search': 'Bounded Spatial Search',
        'bounded-spatial-search': 'Bounded Spatial Search'
      };

      const roles = {
        whole: 'Whole Image',
        region: 'Region',
        unknown: 'Role Not Established'
      };

      if (detections.length > 0) {
        const details = element('details', '');

        const summary = element(
          'summary',
          '',
          'Durable ID Details'
        );

        summary.style.cursor = 'pointer';
        summary.style.fontWeight = '600';

        details.style.marginTop = '12px';

        details.appendChild(summary);

        for (const item of detections) {
          const block = element('div', '');

          block.style.marginTop = '12px';

          row(
            block,
            'Registered Role',
            roles[item.role]
          );

          row(
            block,
            'Detection Method',
            detectionMethods[item.method] ||
              'Not Established'
          );

          const identifier = element(
            'div',
            '',
            item.id
          );

          identifier.style.fontFamily = 'monospace';
          identifier.style.fontSize = '11px';
          identifier.style.overflowWrap = 'anywhere';
          identifier.style.userSelect = 'text';
          identifier.style.marginTop = '6px';

          block.appendChild(identifier);

          if (
            Array.isArray(item.box) &&
            item.box.length === 4 &&
            item.box.every(Number.isFinite)
          ) {
            const [x1, y1, x2, y2] = item.box;

            if (x2 > x1 && y2 > y1) {
              row(
                block,
                'Detection Region',
                `${x1}, ${y1}, ${x2 - x1} × ${y2 - y1} px`
              );
            }
          }

          details.appendChild(block);
        }

        durable.appendChild(details);
      }

      const searchDetails = element('details', '');

      const searchSummary = element(
        'summary',
        '',
        'Detection Search Details'
      );

      searchSummary.style.cursor = 'pointer';
      searchSummary.style.fontWeight = '600';
      searchDetails.style.marginTop = '12px';

      searchDetails.appendChild(searchSummary);

      statusRow(
        searchDetails,
        'Full Image Detection',
        fullStatus
      );

      statusRow(
        searchDetails,
        'Registry-Guided Detection',
        data.region_detection?.status
      );

      statusRow(
        searchDetails,
        'Bounded Spatial Search',
        spatialStatus
      );

      if (
        Number.isInteger(data.spatial_search?.attempts)
      ) {
        row(
          searchDetails,
          'Spatial Search Attempts',
          data.spatial_search.attempts
        );
      }

      if (data.spatial_search?.termination) {
        row(
          searchDetails,
          'Search Termination',
          data.spatial_search.termination
        );
      }

      durable.appendChild(searchDetails);

      durable.appendChild(
        element(
          'div',
          'detail-note',
          'A registered role describes the original asset. ' +
          'Detection regions describe search areas in ' +
          'the selected image. Neither establishes ' +
          'the integrity of the selected image.'
        )
      );

      const verification = section(
        'Original Publication Verification'
      );

      statusRow(
        verification,
        'Overall Integrity',
        original.status
      );

      statusRow(
        verification,
        'Registry Image',
        original.registry_image?.status
      );

      statusRow(
        verification,
        'C2PA',
        original.c2pa?.status
      );

      statusRow(
        verification,
        'OP / CA',
        original.op_ca?.status
      );

      statusRow(
        verification,
        'Cross-Scheme',
        cross.status
      );

      const inputs = section(
        'Original Asset Input Identity'
      );

      statusRow(
        inputs,
        'Cross-Scheme Input Identity',
        cross.verification_input_identity
      );

      inputs.appendChild(
        element(
          'div',
          'detail-note',
          'This comparison concerns the rediscovered ' +
          'original asset, not the selected image.'
        )
      );

      const trustSection = section('Trust');

      statusRow(
        trustSection,
        'Overall Trust',
        trust.status
      );

      statusRow(
        trustSection,
        'Registry Authenticity',
        trust.registry_trust
      );

      statusRow(
        trustSection,
        'C2PA Certificate',
        trust.c2pa_certificate_trust
      );

      statusRow(
        trustSection,
        'CA Signature',
        trust.ca_signature_verification
      );

      statusRow(
        trustSection,
        'CA Issuer Trust',
        trust.ca_issuer_trust
      );

      const elapsed = data.total_elapsed_seconds;

      if (
        typeof elapsed === 'number' &&
        Number.isFinite(elapsed) &&
        elapsed >= 0
      ) {
        row(
          trustSection,
          'API Processing Time',
          elapsed.toFixed(3) + ' seconds'
        );
      }

      body.appendChild(
        element(
          'div',
          'note',
          (isLocalPublication
            ? 'Local demonstration only. '
            : 'Controlled demonstration environment. ') +
          'Rediscovery and ' +
          'original asset integrity do not establish ' +
          'the authenticity of the selected image. ' +
          'Registry authenticity, certificate trust ' +
          'and CA issuer trust remain separate.'
        )
      );
    }

    if (error || !result) {
      body.appendChild(
        element(
          'div',
          'failed',
          mode === 'rediscovery'
            ? 'Rediscovery unavailable'
            : 'Verification unavailable'
        )
      );

      body.appendChild(
        element('p', '', error || 'No result available')
      );

    } else if (mode === 'rediscovery') {
      renderRediscovery(result);

    } else {
      const publication = result.publication;
      const image = result.image;

      body.appendChild(
        element('div', 'headline',
          publication.headline || 'Unknown publication')
      );

      const op = section('Publication — Originator Profile');

      row(
        op,
        'Discovery Method',
        publication.discoveryMethod || 'Direct Discovery',
        'detected'
      );

      row(op, 'CA Discovery', publication.discovery, 'detected');

      const matched = image.status === 'Integrity Matched';

      row(
        op,
        'Image Integrity',
        matched ? 'Matched' : image.status,
        matched ? 'matched' : 'failed'
      );

      if (publication.discoveryMethod === 'Extended OGP') {
        const comparisons = element('div', 'comparisons');

        for (const [label, value] of [
          ['Original Image ↔ CA', image.originalMatched],
          ['Shared Image ↔ CA', image.sharedMatched],
          ['Shared ↔ Original Image', image.imagesMatched]
        ]) {
          row(
            comparisons,
            label,
            value === true
              ? 'Matched'
              : value === false
                ? 'Mismatch'
                : 'Not Checked',
            value === true
              ? 'matched'
              : value === false
                ? 'failed'
                : 'unchecked'
          );
        }

        op.appendChild(comparisons);
      }

      if (image.error) {
        row(op, 'Details', image.error, 'failed');
      }

      row(op, 'CA Signature', 'Not Checked', 'unchecked');

      row(op, 'Issuer (claimed)', publication.issuer || '-');

      const c2pa = section('Image — C2PA');

      const c2paResult = result.c2pa || {};
      const identity = c2paResult.inputIdentity || {};

      const sameInput = identity.status === 'Matched';

      // Do not attribute API results to the selected image
      // unless the input identity has been established.
      const inspection = sameInput
        ? c2paResult.inspection || {}
        : {};

      const softBinding = inspection.soft_binding || {};

      statusRow(
        c2pa,
        'Manifest Discovery',
        inspection.manifest_discovery
      );

      statusRow(
        c2pa,
        'Validation State',
        inspection.validation_state
      );

      statusRow(
        c2pa,
        'Signature Validation',
        inspection.signature_validation
      );

      statusRow(
        c2pa,
        'Hard Binding',
        inspection.hard_binding
      );

      statusRow(
        c2pa,
        'Certificate Trust',
        inspection.certificate_trust
      );

      statusRow(
        c2pa,
        'Soft Binding Integrity',
        softBinding.integrity
      );

      if (c2paResult.status === 'Error') {
        row(
          c2pa,
          'API Status',
          'Unavailable',
          'failed'
        );

        row(
          c2pa,
          'Details',
          c2paResult.error || 'Inspection failed',
          'failed'
        );
      }

      const cross = section('Cross-Scheme Verification');

      statusRow(
        cross,
        'Verification Input Identity',
        identity.status
      );

      const identityNote = sameInput
        ? 'OP/CA and C2PA processed identical image bytes.'
        : identity.status === 'Mismatch'
          ? 'API input identity mismatch. C2PA results cannot be attributed to the selected image.'
          : 'The identity of the verification inputs has not been established.';

      cross.appendChild(
        element('div', 'detail-note', identityNote)
      );

      const durable = section('Durable Content Credentials');

      const blocks = Array.isArray(softBinding.blocks)
        ? softBinding.blocks
        : [];

      function declaredIdStatus(role) {
        if (softBinding.status === 'not-found') {
          return 'not-found';
        }

        if (
          softBinding.status !== 'detected' ||
          softBinding.integrity !== 'matched'
        ) {
          return 'not-checked';
        }

        return blocks.some(block => block.role === role)
          ? 'detected'
          : 'not-found';
      }

      statusRow(
        durable,
        'Declared Whole Image ID',
        declaredIdStatus('whole')
      );

      statusRow(
        durable,
        'Declared Region ID',
        declaredIdStatus('region')
      );

      statusRow(
        durable,
        'Watermark Detection',
        'not-checked'
      );

      statusRow(
        durable,
        'Publication Rediscovery',
        'not-checked'
      );

      durable.appendChild(
        element(
          'div',
          'detail-note',
          'Declared Durable IDs do not establish watermark presence.'
        )
      );

      body.appendChild(
        element(
          'div',
          'note',
          (matched
            ? 'Image integrity matched the discovered CA. '
            : 'Image integrity was not established. ') +
          'The CA signature and issuer trust have not been verified.'
        )
      );
    }

    panel.appendChild(body);
    shadow.appendChild(panel);
    document.body.appendChild(host);
  }

  function showRediscovery(result, error = null) {
    show(result, error, 'rediscovery');
  }

  globalThis.COAProvenanceUI = Object.freeze({
    show,
    showRediscovery
  });

})();
