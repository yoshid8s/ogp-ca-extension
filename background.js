importScripts('coa-api.js', 'coa-facebook-share.js');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'OPG_FETCH') return;

  fetch(message.url, { cache: 'no-store', redirect: 'follow' })
    .then(async (res) => {
      const text = await res.text();
      sendResponse({
        ok: res.ok,
        status: res.status,
        url: res.url,
        text
      });
    })
    .catch((error) => {
      sendResponse({
        ok: false,
        error: String(error)
      });
    });

  return true;
});

// COA Content Provenance context menu

const COA_VERIFY_MENU = 'coa-verify-provenance';
const COA_REDISCOVER_MENU = 'coa-rediscover-publication';
const COA_FACEBOOK_MENU = 'coa-share-facebook';
const COA_DOWNLOAD_MENU = 'coa-download-original';
const COA_FACEBOOK_IMAGE_MENU = 'coa-share-image-facebook';

const COA_SHARE_PATTERNS = [
  'http://localhost/projects/hillside-notes/*',
  'http://localhost/share/hillside-notes/*',
  'https://mayumirui.com/projects/hillside-notes/*',
  'https://mayumirui.com/share/hillside-notes/*'
];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    const menus = [
      {
        id: COA_VERIFY_MENU,
        title: 'Verify Content Provenance',
        contexts: ['image'],
        documentUrlPatterns: [
          'http://localhost/*',
          'https://mayumirui.com/*'
        ]
      },
      {
        id: COA_REDISCOVER_MENU,
        title: 'Rediscover Original Publication',
        contexts: ['image'],
        documentUrlPatterns: [
          'http://localhost/*',
          'https://mayumirui.com/*',
          'https://www.facebook.com/*'
        ]
      },
      {
        id: COA_FACEBOOK_MENU,
        title: 'Share Publication on Facebook',
        contexts: ['image'],
        documentUrlPatterns: COA_SHARE_PATTERNS
      },
      {
        id: COA_DOWNLOAD_MENU,
        title: 'Download Original Image for Sharing',
        contexts: ['image'],
        documentUrlPatterns: COA_SHARE_PATTERNS
      },
      {
        id: COA_FACEBOOK_IMAGE_MENU,
        title: 'Share Image on Facebook',
        contexts: ['image'],
        documentUrlPatterns: COA_SHARE_PATTERNS
      }
    ];

    for (const menu of menus) {
      chrome.contextMenus.create(menu, () => {
        if (chrome.runtime.lastError) {
          console.error(
            '[COA] Menu registration failed:',
            menu.id,
            chrome.runtime.lastError.message
          );
        }
      });
    }
  });
});

function resolveCoaShareTarget(info) {
  const pageUrl = new URL(info.pageUrl);
  const imageUrl = new URL(info.srcUrl);

  const allowedOrigins = [
    'http://localhost:4324',
    'https://mayumirui.com'
  ];

  if (
    !allowedOrigins.includes(pageUrl.origin) ||
    imageUrl.origin !== pageUrl.origin
  ) {
    throw new Error('Unsupported sharing origin');
  }

  if (
    imageUrl.username ||
    imageUrl.password ||
    imageUrl.search ||
    imageUrl.hash
  ) {
    throw new Error('Unsupported image URL');
  }

  const match = imageUrl.pathname.match(
    /^\/images\/works\/hillside-notes\/(hillside-notes-(?:0[1-9]|1[0-4]))\.jpg$/
  );

  if (!match) {
    throw new Error('Unsupported sharing image');
  }

  const imageId = match[1];

  const publicationPath =
    '/projects/hillside-notes/';

  const sharePath =
    `/share/hillside-notes/${imageId}/`;

  if (
    pageUrl.pathname !== publicationPath &&
    pageUrl.pathname !== sharePath
  ) {
    throw new Error('Page and image reference mismatch');
  }

  return {
    imageId,
    imageUrl: imageUrl.href,
    filename: `${imageId}.jpg`,
    shareUrl: `https://mayumirui.com${sharePath}`
  };
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (![
    COA_VERIFY_MENU,
    COA_REDISCOVER_MENU,
    COA_FACEBOOK_MENU,
    COA_DOWNLOAD_MENU,
    COA_FACEBOOK_IMAGE_MENU
  ].includes(info.menuItemId)) {
    return;
  }

  if (tab?.id == null || !info.srcUrl || !info.pageUrl) {
    return;
  }

  try {
    const pageUrl = new URL(info.pageUrl);

    const local = pageUrl.origin === 'http://localhost:4324';
    const production = pageUrl.origin === 'https://mayumirui.com';
    const facebook = pageUrl.origin === 'https://www.facebook.com';

    const allowed =
      info.menuItemId === COA_REDISCOVER_MENU
        ? local || production || facebook
        : info.menuItemId === COA_VERIFY_MENU
          ? local || production
          : local || production;

    if (!allowed) {
      return;
    }

    if (info.menuItemId === COA_FACEBOOK_IMAGE_MENU) {
      const target = resolveCoaShareTarget(info);
      const original = await fetchCoaOriginalForSharing(target);

      console.log('[COA] Original image prepared', {
        filename: original.filename,
        size: original.size,
        sha256: original.sha256
      });

      await cleanupExpiredCoaFacebookShares();

      const facebookTab = await chrome.tabs.create({
        url: 'about:blank',
        active: false
      });

      try {
        await storeCoaFacebookShare(
          facebookTab.id,
          original
        );

        await chrome.tabs.update(facebookTab.id, {
          url: 'https://www.facebook.com/',
          active: true
        });
      } catch (error) {
        await Promise.allSettled([
          removeCoaFacebookShare(facebookTab.id),
          chrome.tabs.remove(facebookTab.id)
        ]);

        throw error;
      }

      console.log('[COA] Facebook sharing tab opened', {
        tabId: facebookTab.id,
        filename: original.filename,
        size: original.size,
        sha256: original.sha256
      });

      return;
    }

    if (info.menuItemId === COA_FACEBOOK_MENU) {
      const target = resolveCoaShareTarget(info);

      const facebookUrl = new URL(
        'https://www.facebook.com/sharer/sharer.php'
      );

      facebookUrl.searchParams.set(
        'u',
        target.shareUrl
      );

      console.log('[COA] Facebook sharing', target);

      await chrome.tabs.create({
        url: facebookUrl.href
      });

      return;
    }

    if (info.menuItemId === COA_DOWNLOAD_MENU) {
      const target = resolveCoaShareTarget(info);

      const downloadId = await chrome.downloads.download({
        url: target.imageUrl,
        filename: target.filename,
        saveAs: true,
        conflictAction: 'uniquify'
      });

      console.log('[COA] Original image download', {
        ...target,
        downloadId
      });

      return;
    }

    if (
      facebook &&
      info.menuItemId === COA_REDISCOVER_MENU
    ) {
      const frameId = info.frameId ?? 0;

      console.log('[COA] Checking receiver readiness', {
        tabId: tab.id,
        frameId,
        origin: pageUrl.origin
      });

      try {
        const readiness = await chrome.tabs.sendMessage(
          tab.id,
          { type: 'COA_PING' },
          { frameId }
        );

        if (
          readiness?.ok !== true ||
          readiness?.ready !== true ||
          readiness?.origin !== pageUrl.origin
        ) {
          throw new Error('COA receiver is not ready');
        }

        console.log('[COA] Receiver ready', readiness);
      } catch (error) {
        console.error(
          '[COA] Receiver readiness failed:',
          error.message
        );

        return;
      }

      try {
        const selected = await fetchCoaFacebookImage(
          info.srcUrl
        );

        const result = await requestCoaApi(
          pageUrl.origin,
          'rediscover',
          selected.buffer
        );

        await chrome.tabs.sendMessage(
          tab.id,
          {
            type: 'COA_FACEBOOK_REDISCOVERY_RESULT',
            pageUrl: pageUrl.href,
            result,
            selectedImage: {
              imageUrl: selected.imageUrl,
              contentType: selected.contentType,
              base64: encodeCoaImageBuffer(selected.buffer)
            }
          },
          { frameId }
        );
      } catch (error) {
        await chrome.tabs.sendMessage(
          tab.id,
          {
            type: 'COA_FACEBOOK_REDISCOVERY_RESULT',
            pageUrl: pageUrl.href,
            error: error.message
          },
          { frameId }
        );
      }

      return;
    }

    await chrome.tabs.sendMessage(
      tab.id,
      {
        type: info.menuItemId === COA_REDISCOVER_MENU
          ? 'COA_REDISCOVER_IMAGE'
          : 'COA_VERIFY_IMAGE',
        imageUrl: info.srcUrl,
        pageUrl: info.pageUrl
      },
      {
        frameId: info.frameId ?? 0
      }
    );

  } catch (error) {
    console.error('[COA] Image selection failed:', error.message);
  }
});
