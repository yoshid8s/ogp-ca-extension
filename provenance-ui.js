(function () {
  'use strict';

  function show(result, error = null) {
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

    if (error || !result) {
      body.appendChild(
        element('div', 'failed', 'Verification unavailable')
      );

      body.appendChild(
        element('p', '', error || 'No result available')
      );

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

      row(c2pa, 'Manifest', 'Not Checked', 'unchecked');
      row(c2pa, 'Certificate Trust', 'Not Checked', 'unchecked');

      const durable = section('Durable Content Credentials');

      row(durable, 'Whole Image ID', 'Not Checked', 'unchecked');
      row(durable, 'Region ID', 'Not Checked', 'unchecked');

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

  globalThis.COAProvenanceUI = Object.freeze({ show });

})();
