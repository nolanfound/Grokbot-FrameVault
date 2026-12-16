const tabVideos = new Map();
const downloadNamesById = new Map();
const downloadNamesByUrl = new Map();

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  const name =
    downloadNamesById.get(item.id) ||
    downloadNamesByUrl.get(item.url) ||
    downloadNamesByUrl.get(item.finalUrl);

  if (name && item.byExtensionId === chrome.runtime.id) {
    downloadNamesById.delete(item.id);
    downloadNamesByUrl.delete(item.url);
    downloadNamesByUrl.delete(item.finalUrl);
    suggest({ filename: name, conflictAction: 'uniquify' });
    return;
  }
});

function sanitizeFilename(name) {
  return (name || 'douyin_author')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || 'douyin_author';
}

function randomCode(len = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function formatYYMMDD(tsSeconds) {
  if (!tsSeconds || !Number.isFinite(tsSeconds) || tsSeconds <= 0) return '';
  const d = new Date(tsSeconds * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function sanitizeSubdir(dir, author) {
  if (!dir || typeof dir !== 'string') return '';
  const replaced = dir.replace(/\{author\}/g, sanitizeFilename(author));
  return replaced
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.replace(/[:*?"<>|\r\n]+/g, '_').trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

async function getDownloadSettings() {
  const data = await chrome.storage.local.get(['downloadDir', 'saveAs']).catch(() => ({}));
  return {
    downloadDir: typeof data.downloadDir === 'string' ? data.downloadDir : '',
    saveAs: Boolean(data.saveAs)
  };
}

function buildFilename(video, downloadDir = '') {
  const author = sanitizeFilename(video?.author);
  const datePart = formatYYMMDD(video?.createTime);
  const rand = randomCode(6);
  const base = datePart ? `${author}_${datePart}_${rand}.mp4` : `${author}_${rand}.mp4`;
  const subdir = sanitizeSubdir(downloadDir, video?.author);
  return subdir ? `${subdir}/${base}` : base;
}

async function pickWorkingUrl(video) {
  const candidates = Array.isArray(video?.urls) && video.urls.length > 0
    ? video.urls
    : video?.url
      ? [video.url]
      : [];

  for (const u of candidates) {
    try {
      const res = await fetch(u, {
        credentials: 'include',
        headers: { Range: 'bytes=0-1023' },
        redirect: 'follow'
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) {
        return res.url || u;
      }
    } catch (_) {}
  }
  return null;
}

async function downloadVideo(video) {
  if (!video?.url && !video?.urls?.length) {
    throw new Error('No video URL');
  }
  const workingUrl = await pickWorkingUrl(video);
  if (!workingUrl) {
    throw new Error('Video URL unavailable');
  }
  const settings = await getDownloadSettings();
  const filename = buildFilename(video, settings.downloadDir);
  downloadNamesByUrl.set(workingUrl, filename);
  const downloadId = await chrome.downloads.download({
    url: workingUrl,
    filename,
    conflictAction: 'uniquify',
    saveAs: settings.saveAs
  });
  if (downloadId != null) {
    downloadNamesById.set(downloadId, filename);
  }
  return downloadId;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  tabVideos.delete(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabVideos.delete(tabId);
    chrome.runtime.sendMessage({ type: 'VIDEOS_UPDATED', tabId }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'RESET_VIDEOS' && sender.tab?.id != null) {
    const tabId = sender.tab.id;
    tabVideos.delete(tabId);
    chrome.runtime.sendMessage({ type: 'VIDEOS_UPDATED', tabId }).catch(() => {});
    return false;
  }

  if (msg?.type === 'ADD_VIDEOS' && sender.tab?.id != null) {
    const tabId = sender.tab.id;
    if (!tabVideos.has(tabId)) tabVideos.set(tabId, new Map());
    const map = tabVideos.get(tabId);
    for (const v of msg.videos || []) {
      if (v?.id && v?.url) map.set(v.id, v);
    }
    chrome.runtime.sendMessage({ type: 'VIDEOS_UPDATED', tabId }).catch(() => {});
    return false;
  }

  if (msg?.type === 'GET_VIDEOS') {
    const map = tabVideos.get(msg.tabId);
    sendResponse({ videos: map ? Array.from(map.values()) : [] });
    return true;
  }

  if (msg?.type === 'OPEN_SIDE_PANEL' && sender.tab?.id != null) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    return false;
  }

  if (msg?.type === 'DOWNLOAD_ONE') {
    downloadVideo(msg.video).then(() => sendResponse({ ok: true })).catch((err) => {
      sendResponse({ ok: false, error: String(err) });
    });
    return true;
  }

  if (msg?.type === 'DOWNLOAD_BATCH') {
    const list = msg.videos || [];
    (async () => {
      for (const v of list) {
        try {
          await downloadVideo(v);
        } catch (_) {}
        await new Promise((r) => setTimeout(r, 400));
      }
      sendResponse({ ok: true, count: list.length });
    })();
    return true;
  }
});
