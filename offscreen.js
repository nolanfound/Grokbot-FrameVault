// Offscreen document: has DOM APIs the MV3 service worker lacks
// (URL.createObjectURL). Fetches media bytes with host permissions,
// mints a blob URL, and hands it back for chrome.downloads.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'YX_FETCH_BLOB') return;
  (async () => {
    try {
      const res = await fetch(msg.url, { credentials: 'include' });
      if (!res.ok) {
        sendResponse({ ok: false, status: res.status });
        return;
      }
      const blob = await res.blob();
      const type = (blob.type || res.headers.get('content-type') || '').toLowerCase();
      const looksVideo = type.startsWith('video/') || type.includes('octet-stream') || type === '';
      if (!looksVideo || blob.size <= 10240) {
        sendResponse({ ok: false, status: res.status, size: blob.size, type });
        return;
      }
      const typed = type.startsWith('video/') ? blob : new Blob([blob], { type: 'video/mp4' });
      sendResponse({ ok: true, blobUrl: URL.createObjectURL(typed), size: blob.size, type });
    } catch (err) {
      sendResponse({ ok: false, error: String(err?.message || err) });
    }
  })();
  return true;
});
