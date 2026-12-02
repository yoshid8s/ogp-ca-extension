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

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: COA_VERIFY_MENU,
      title: 'Verify Content Provenance',
      contexts: ['image'],
      documentUrlPatterns: [
        'http://localhost/*'
      ]
    }, () => {
      if (chrome.runtime.lastError) {
        console.error(
          '[COA] Menu registration failed:',
          chrome.runtime.lastError.message
        );
      }
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== COA_VERIFY_MENU) return;

  if (tab?.id == null || !info.srcUrl || !info.pageUrl) {
    return;
  }

  try {
    const pageUrl = new URL(info.pageUrl);

    if (pageUrl.origin !== 'http://localhost:4324') {
      return;
    }

    await chrome.tabs.sendMessage(
      tab.id,
      {
        type: 'COA_VERIFY_IMAGE',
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
