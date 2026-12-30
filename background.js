const tabVideos = new Map();
const downloadNamesById = new Map();
const downloadNamesByUrl = new Map();
const MAX_VIDEOS_PER_TAB = 500;

const PLATFORM_HOSTS = {
  douyin: ['douyin.com'],
  tiktok: ['tiktok.com'],
  xiaohongshu: ['xiaohongshu.com', 'rednote.com'],
  instagram: ['instagram.com'],
  linkedin: ['linkedin.com']
};
// Only these CDN suffixes may ever be downloaded or previewed. This stops a
// page script from spoofing a message and making the extension fetch an
// arbitrary URL.
const ALLOWED_MEDIA_SUFFIXES = [
  'douyinvod.com', 'douyincdn.com', 'douyinpic.com', 'byteimg.com',
  'bytevcloudapi.com', 'zjcdn.com', 'toutiaovod.com', 'toutiaocdn.com',
  'snssdk.com', 'douyin.com',
  'tiktokv.com', 'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com',
  'muscdn.com', 'byteoversea.com', 'ibytedtos.com', 'tiktok.com',
  'xhscdn.com', 'xhscdn.net', 'xiaohongshu.com', 'rednote.com', 'rednotecdn.com',
  'cdninstagram.com', 'fbcdn.net', 'instagram.com',
  'licdn.com', 'linkedin.com'
];
const PLATFORM_LABEL = {
  douyin: 'douyin', tiktok: 'tiktok', xiaohongshu: 'xiaohongshu',
  instagram: 'instagram', linkedin: 'linkedin'
};

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

function hostMatches(hostname, suffix) {
  return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

function isPlaylistUrl(value) {
  try {
    const path = new URL(value).pathname.toLowerCase();
    return path.endsWith('.m3u8') || path.includes('.m3u8');
  } catch (_) {
    return /\.m3u8(\?|#|$)/i.test(String(value || ''));
  }
}

function isRangedSegmentUrl(value) {
  return /[?&](bytestart|byteend)=/i.test(String(value || ''));
}

function isAllowedMediaUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' &&
      !isPlaylistUrl(value) &&
      !isRangedSegmentUrl(value) &&
      ALLOWED_MEDIA_SUFFIXES.some((s) => hostMatches(u.hostname, s));
  } catch (_) {
    return false;
  }
}

function platformOfTabUrl(value) {
  try {
    const { hostname } = new URL(value);
    for (const [platform, suffixes] of Object.entries(PLATFORM_HOSTS)) {
      if (suffixes.some((s) => hostMatches(hostname, s))) return platform;
    }
  } catch (_) {}
  return null;
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanPageUrl(value, platform) {
  if (typeof value !== 'string') return '';
  try {
    const u = new URL(value);
    const hosts = PLATFORM_HOSTS[platform] || [];
    if (u.protocol !== 'https:' || !hosts.some((h) => hostMatches(u.hostname, h))) return '';
    return `${u.origin}${u.pathname}`;
  } catch (_) {
    return '';
  }
}

function isSpecificVideoPageUrl(value) {
  return /\/video\/|\/note\/|\/explore\/[0-9a-f]{24}|\/discovery\/item\/|\/reel\/|\/reels\/|\/p\/|\/posts\/|\/feed\/update\//i
    .test(String(value || ''));
}

function canonicalVideoUrl(video) {
  const pageUrl = typeof video?.pageUrl === 'string' ? video.pageUrl : '';
  if (pageUrl && isSpecificVideoPageUrl(pageUrl)) return pageUrl;
  const id = String(video?.id || '');
  if (video?.platform === 'douyin' && /^\d+$/.test(id)) {
    return `https://www.douyin.com/video/${id}`;
  }
  if (video?.platform === 'xiaohongshu' && /^[0-9a-f]{24}$/i.test(id)) {
    return `https://www.xiaohongshu.com/explore/${id}`;
  }
  if (video?.platform === 'tiktok' && /^\d+$/.test(id)) {
    return `https://www.tiktok.com/video/${id}`;
  }
  return pageUrl;
}

function captionDataUrl(text) {
  const bytes = new TextEncoder().encode(`\uFEFF${text}`);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:text/plain;charset=utf-8;base64,${btoa(binary)}`;
}

function sanitizeVideo(raw, expectedPlatform) {
  if (!raw || typeof raw !== 'object') return null;
  const platform = PLATFORM_LABEL[raw.platform] ? raw.platform : expectedPlatform;
  if (!platform || (expectedPlatform && platform !== expectedPlatform)) return null;
  const id = cleanText(String(raw.id || ''), 64);
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  const urls = [];
  const seen = new Set();
  for (const u of [...(Array.isArray(raw.urls) ? raw.urls : []), raw.url]) {
    if (typeof u === 'string' && isAllowedMediaUrl(u) && !seen.has(u)) {
      seen.add(u);
      urls.push(u);
      if (urls.length >= 12) break;
    }
  }
  if (urls.length === 0 && !raw.needsResolve) return null;
  const createTime = Number(raw.createTime);
  const duration = Number(raw.duration);
  return {
    id,
    platform,
    author: cleanText(raw.author, 80) || `${platform}_author`,
    desc: cleanText(raw.desc, 1000),
    cover: isAllowedMediaUrl(raw.cover) ? raw.cover : '',
    createTime: Number.isFinite(createTime) && createTime > 0 ? Math.floor(createTime) : null,
    duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    url: urls[0] || '',
    urls,
    needsResolve: urls.length === 0,
    detailUrl: (() => {
      // Session-only: may carry xsec_token needed for the detail fetch.
      // Never written to download history.
      if (typeof raw.detailUrl !== 'string') return '';
      try {
        const u = new URL(raw.detailUrl);
        const hosts = PLATFORM_HOSTS[platform] || [];
        return u.protocol === 'https:' && hosts.some((h) => hostMatches(u.hostname, h)) ? u.href : '';
      } catch (_) { return ''; }
    })(),
    pageUrl: cleanPageUrl(raw.pageUrl, platform)
  };
}

// ---- per-tab captured list, mirrored to session storage so a service
// worker restart does not empty the side panel ----
let restorePromise = null;
function restoreSession() {
  if (!restorePromise) {
    restorePromise = chrome.storage.session.get('tabVideos')
      .then((data) => {
        const saved = data?.tabVideos || {};
        for (const [tabId, videos] of Object.entries(saved)) {
          const map = new Map();
          for (const v of videos || []) {
            const clean = sanitizeVideo(v, v?.platform);
            if (clean) map.set(clean.id, clean);
          }
          if (map.size) tabVideos.set(Number(tabId), map);
        }
      })
      .catch(() => {});
  }
  return restorePromise;
}

let persistTimer = null;
function persistSession() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const out = {};
    for (const [tabId, map] of tabVideos.entries()) out[tabId] = Array.from(map.values());
    chrome.storage.session.set({ tabVideos: out }).catch(() => {});
  }, 300);
}

function notifyUpdated(tabId) {
  chrome.runtime.sendMessage({ type: 'VIDEOS_UPDATED', tabId }).catch(() => {});
}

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
  } else {
    // Must always call suggest, otherwise filename determination stalls
    // and Chrome falls back to guessing from MIME type (.txt).
    suggest();
  }
});

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// Relative chrome.downloads paths stay well under Windows MAX_PATH (260)
// after the browser download-directory prefix is added.
const MAX_RELATIVE_DOWNLOAD_PATH = 180;

function sanitizePathSegment(name, fallback = 'author', maxLen = 40) {
  let out = String(name || fallback)
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, maxLen)
    .replace(/[. ]+$/g, '');
  if (!out) out = fallback;
  const stem = out.split('.')[0];
  if (WINDOWS_RESERVED_NAME.test(out) || WINDOWS_RESERVED_NAME.test(stem)) {
    out = `_${out}`;
  }
  return out;
}

function sanitizeFilename(name) {
  return sanitizePathSegment(name, 'author', 40);
}

function capRelativeDownloadPath(relPath) {
  const raw = String(relPath || '').replace(/\\/g, '/');
  if (raw.length <= MAX_RELATIVE_DOWNLOAD_PATH) return raw;
  const parts = raw.split('/').filter(Boolean);
  const file = parts.pop() || 'video.mp4';
  const extMatch = file.match(/(\.[A-Za-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  let base = ext ? file.slice(0, -ext.length) : file;
  let dir = parts.join('/');
  const join = () => (dir ? `${dir}/${base}${ext}` : `${base}${ext}`);
  while (join().length > MAX_RELATIVE_DOWNLOAD_PATH && dir.length > 0) {
    dir = dir.slice(0, -1).replace(/\/+$/g, '').replace(/[. ]+$/g, '');
  }
  while (join().length > MAX_RELATIVE_DOWNLOAD_PATH && base.length > 8) {
    base = base.slice(0, -1).replace(/[. ]+$/g, '');
  }
  return join();
}

function randomCode(len = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}

function formatYYMMDD(tsSeconds) {
  if (!tsSeconds) return '';
  const d = new Date(tsSeconds * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function sanitizeSubdir(dir, video) {
  if (!dir || typeof dir !== 'string') return '';
  const replaced = dir
    .replace(/\{author\}/g, sanitizeFilename(video?.author))
    .replace(/\{platform\}/g, PLATFORM_LABEL[video?.platform] || 'video');
  return replaced
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => sanitizePathSegment(seg, '', 40))
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

async function getDownloadSettings() {
  const data = await chrome.storage.local.get(['downloadDir', 'saveAs', 'coverWithVideo', 'captionWithVideo']).catch(() => ({}));
  return {
    downloadDir: typeof data.downloadDir === 'string' ? data.downloadDir : '',
    saveAs: Boolean(data.saveAs),
    coverWithVideo: Boolean(data.coverWithVideo),
    captionWithVideo: Boolean(data.captionWithVideo)
  };
}

function buildFilename(video, downloadDir = '', suffix = '', ext = 'mp4') {
  const author = sanitizeFilename(video?.author);
  const datePart = formatYYMMDD(video?.createTime);
  const platform = PLATFORM_LABEL[video?.platform] || 'video';
  const base = datePart
    ? `${platform}_${author}_${datePart}_${randomCode()}${suffix}.${ext}`
    : `${platform}_${author}_${randomCode()}${suffix}.${ext}`;
  const subdir = sanitizeSubdir(downloadDir, video);
  const safeBase = sanitizePathSegment(base.replace(/\.[^.]+$/, ''), 'video', 80) +
    `.${String(ext || 'mp4').replace(/[^A-Za-z0-9]/g, '') || 'mp4'}`;
  return capRelativeDownloadPath(subdir ? `${subdir}/${safeBase}` : safeBase);
}

function coverExtension(url) {
  try {
    const path = new URL(url).pathname.toLowerCase();
    const m = path.match(/\.(jpe?g|png|webp|avif)$/);
    if (m) return m[1] === 'jpeg' ? 'jpg' : m[1];
  } catch (_) {}
  return 'jpg';
}

async function downloadCover(rawVideo, expectedPlatform = null, presetFilename = null) {
  const video = sanitizeVideo(rawVideo, expectedPlatform);
  if (!video?.cover) throw new Error('没有捕获到封面地址');
  const settings = await getDownloadSettings();
  const filename = presetFilename || buildFilename(video, settings.downloadDir, '_cover', coverExtension(video.cover));
  downloadNamesByUrl.set(video.cover, filename);
  try {
    const downloadId = await chrome.downloads.download({
      url: video.cover,
      filename,
      conflictAction: 'uniquify',
      saveAs: settings.saveAs
    });
    if (downloadId != null) downloadNamesById.set(downloadId, filename);
    return downloadId;
  } catch (err) {
    downloadNamesByUrl.delete(video.cover);
    throw err;
  }
}

async function probeUrl(u) {
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(u, {
        credentials: 'include',
        headers: { Range: 'bytes=0-1023' },
        redirect: 'follow',
        signal: controller.signal
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('mpegurl') || ct.includes('m3u8')) return 'http-error';
      // CDN error pages often come back as HTML; Chrome would save those as .htm.
      if (ct.includes('text/html') || ct.includes('application/xhtml') || ct.startsWith('text/')) {
        return 'http-error';
      }
      if (res.ok && isAllowedMediaUrl(res.url || u)) {
        return res.url || u;
      }
      return 'http-error';
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function pickWorkingUrl(video) {
  const candidates = video.urls;
  for (const u of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(u, {
        credentials: 'include',
        headers: { Range: 'bytes=0-1023' },
        redirect: 'follow',
        signal: controller.signal
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('mpegurl') || ct.includes('m3u8')) continue;
      if (res.ok && !ct.startsWith('text/') && isAllowedMediaUrl(res.url || u)) {
        return res.url || u;
      }
    } catch (_) {
    } finally {
      clearTimeout(timer);
    }
  }
  // Probing can fail for reasons the download itself would not (CORS,
  // range handling). Fall back to the best candidate instead of giving up.
  return candidates[0] || null;
}

const HISTORY_KEY = 'downloadedIds';
const HISTORY_CAP = 2000;

function historyTime(value) {
  return typeof value === 'number' ? value : Number(value?.t) || 0;
}

async function readHistoryMap() {
  const data = await chrome.storage.local.get(HISTORY_KEY).catch(() => ({}));
  return data[HISTORY_KEY] && typeof data[HISTORY_KEY] === 'object' ? data[HISTORY_KEY] : {};
}

async function markDownloaded(video, filename = '') {
  try {
    const map = await readHistoryMap();
    map[`${video.platform}:${video.id}`] = {
      t: Date.now(),
      author: video.author || '',
      desc: (video.desc || '').slice(0, 200),
      cover: video.cover || '',
      pageUrl: video.pageUrl || '',
      filename
    };
    const entries = Object.entries(map);
    if (entries.length > HISTORY_CAP) {
      entries.sort((a, b) => historyTime(a[1]) - historyTime(b[1]));
      for (const [key] of entries.slice(0, entries.length - HISTORY_CAP)) delete map[key];
    }
    await chrome.storage.local.set({ [HISTORY_KEY]: map });
    chrome.runtime.sendMessage({ type: 'HISTORY_UPDATED' }).catch(() => {});
  } catch (_) {}
}

async function getDownloadedKeys() {
  return Object.keys(await readHistoryMap());
}

async function getHistoryEntries() {
  const map = await readHistoryMap();
  return Object.entries(map)
    .map(([key, value]) => {
      const sep = key.indexOf(':');
      const base = { key, platform: key.slice(0, sep), id: key.slice(sep + 1) };
      return typeof value === 'number'
        ? { ...base, t: value, author: '', desc: '', cover: '', pageUrl: '', filename: '' }
        : { ...base, t: historyTime(value), author: value?.author || '', desc: value?.desc || '',
            cover: value?.cover || '', pageUrl: value?.pageUrl || '', filename: value?.filename || '' };
    })
    .sort((a, b) => b.t - a.t);
}

async function downloadCaption(video, videoFilename) {
  const date = video.createTime
    ? new Date(video.createTime * 1000).toLocaleString('zh-CN', { hour12: false })
    : '';
  const pageUrl = canonicalVideoUrl(video);
  const lines = [
    `标题/文案：${video.desc || ''}`,
    `作者：${video.author || ''}`,
    `平台：${video.platform}`,
    date ? `发布时间：${date}` : '',
    pageUrl ? `原链接：${pageUrl}` : '',
    `视频ID：${video.id}`,
    `下载时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`
  ].filter(Boolean);
  const text = lines.join('\n') + '\n';
  const filename = videoFilename.replace(/\.mp4$/, '.txt');
  // MV3 service workers have no URL.createObjectURL. Use a base64 data URL
  // and register the filename so onDeterminingFilename can suggest it;
  // Chrome otherwise ignores options.filename for data: URLs.
  const url = captionDataUrl(text);
  downloadNamesByUrl.set(url, filename);
  try {
    const downloadId = await chrome.downloads.download({
      url, filename, conflictAction: 'uniquify', saveAs: false
    });
    if (downloadId != null) downloadNamesById.set(downloadId, filename);
    return downloadId;
  } catch (err) {
    downloadNamesByUrl.delete(url);
    throw err;
  }
}


// downloads.download resolves even on HTTP errors; completion only
// shows up in onChanged. Wait for the real outcome.
function waitDownloadDone(downloadId, timeoutMs = 10 * 60 * 1000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { cleanup(); resolve(false); }, timeoutMs);
    const cleanup = () => { clearTimeout(timer); chrome.downloads.onChanged.removeListener(listener); };
    const listener = (delta) => {
      if (delta.id !== downloadId) return;
      if (delta.state?.current === 'complete') { cleanup(); resolve(true); }
      else if (delta.state?.current === 'interrupted') { cleanup(); resolve(false); }
    };
    chrome.downloads.onChanged.addListener(listener);
    chrome.downloads.search({ id: downloadId }).then(([item]) => {
      if (item?.state === 'complete') { cleanup(); resolve(true); }
      else if (item?.state === 'interrupted') { cleanup(); resolve(false); }
    }).catch(() => {});
  });
}

// Wait briefly for a download to fail fast (expired signed URL -> 403
// HTML -> Chrome renames to .htm/.txt and interrupts). Large files stay
// 'pending' past the grace window and count as started.
function waitDownloadSettled(downloadId, graceMs = 5000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { cleanup(); resolve('pending'); }, graceMs);
    const cleanup = () => { clearTimeout(timer); chrome.downloads.onChanged.removeListener(listener); };
    const listener = (delta) => {
      if (delta.id !== downloadId) return;
      if (delta.state?.current === 'complete') { cleanup(); resolve('complete'); }
      else if (delta.state?.current === 'interrupted') { cleanup(); resolve('interrupted'); }
    };
    chrome.downloads.onChanged.addListener(listener);
    chrome.downloads.search({ id: downloadId }).then(([item]) => {
      if (item?.state === 'complete') { cleanup(); resolve('complete'); }
      else if (item?.state === 'interrupted') { cleanup(); resolve('interrupted'); }
    }).catch(() => {});
  });
}

async function downloadVideo(rawVideo, expectedPlatform = null) {
  const video = sanitizeVideo(rawVideo, expectedPlatform);
  if (!video) throw new Error('无法识别的视频地址');
  if (!video.urls.length) throw new Error('没有可直接保存的 MP4 地址');
  const settings = await getDownloadSettings();
  const filename = buildFilename(video, settings.downloadDir);
  // Try candidates in quality order. Probe first; a candidate whose
  // download interrupts fast (expired URL / HTML error page) falls
  // through to the next candidate instead of landing as .htm/.txt.
  const probed = [];
  let httpErrors = 0;
  for (const u of video.urls) {
    const finalUrl = await probeUrl(u);
    if (finalUrl === 'http-error') httpErrors++;
    else if (finalUrl) probed.push(finalUrl);
  }
  if (!probed.length && httpErrors === video.urls.length) {
    throw new Error('直链已过期，请刷新页面后重试');
  }
  const attempts = probed.length ? probed : video.urls.slice(0, 1);
  let lastError = null;
  const failedIds = [];
  const erasedIds = new Set();
  const eraseFailedDownload = async (failedId) => {
    if (failedId == null || erasedIds.has(failedId)) return;
    erasedIds.add(failedId);
    await chrome.downloads.erase({ id: failedId }).catch(() => {});
    downloadNamesById.delete(failedId);
  };
  for (let i = 0; i < attempts.length; i++) {
    const downloadUrl = attempts[i];
    downloadNamesByUrl.set(downloadUrl, filename);
    try {
      const downloadId = await chrome.downloads.download({
        url: downloadUrl,
        filename,
        conflictAction: 'uniquify',
        saveAs: settings.saveAs
      });
      if (downloadId != null) downloadNamesById.set(downloadId, filename);
      const settled = downloadId != null ? await waitDownloadSettled(downloadId) : 'interrupted';
      if (settled === 'interrupted') {
        lastError = new Error('下载失败，直链可能已过期，请刷新页面后重试');
        if (downloadId != null) {
          failedIds.push(downloadId);
          // Keep the last failed attempt only when every candidate failed.
          if (i < attempts.length - 1) await eraseFailedDownload(downloadId);
        }
        continue;
      }
      for (const failedId of failedIds) await eraseFailedDownload(failedId);
      markDownloaded(video, filename);
      if (settings.captionWithVideo) {
        downloadCaption(video, filename).catch(() => {});
      }
      if (settings.coverWithVideo && video.cover) {
        const coverName = filename.replace(/\.mp4$/, `_cover.${coverExtension(video.cover)}`);
        downloadCover(video, expectedPlatform, coverName).catch(() => {});
      }
      return downloadId;
    } catch (err) {
      lastError = err;
    } finally {
      downloadNamesByUrl.delete(downloadUrl);
    }
  }
  throw lastError || new Error('视频地址不可用，请刷新页面后重试');
}

chrome.tabs.onRemoved.addListener((tabId) => {
  tabVideos.delete(tabId);
  persistSession();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabVideos.delete(tabId);
    persistSession();
    notifyUpdated(tabId);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const senderPlatform = sender.tab?.url ? platformOfTabUrl(sender.tab.url) : null;

  if (msg?.type === 'RESET_VIDEOS' && sender.tab?.id != null && senderPlatform) {
    tabVideos.delete(sender.tab.id);
    persistSession();
    notifyUpdated(sender.tab.id);
    return false;
  }

  if (msg?.type === 'ADD_VIDEOS' && sender.tab?.id != null && senderPlatform) {
    const tabId = sender.tab.id;
    restoreSession().then(() => {
      if (!tabVideos.has(tabId)) tabVideos.set(tabId, new Map());
      const map = tabVideos.get(tabId);
      for (const raw of msg.videos || []) {
        const v = sanitizeVideo(raw, senderPlatform);
        if (!v) continue;
        const prev = map.get(v.id);
        if (prev?.url && v.needsResolve) continue;
        map.set(v.id, v);
      }
      while (map.size > MAX_VIDEOS_PER_TAB) map.delete(map.keys().next().value);
      persistSession();
      notifyUpdated(tabId);
    });
    return false;
  }

  if (msg?.type === 'GET_VIDEOS') {
    restoreSession().then(() => {
      const map = tabVideos.get(msg.tabId);
      sendResponse({ videos: map ? Array.from(map.values()) : [] });
    });
    return true;
  }

  if (msg?.type === 'CLEAR_VIDEOS' && typeof msg.tabId === 'number') {
    tabVideos.delete(msg.tabId);
    persistSession();
    notifyUpdated(msg.tabId);
    sendResponse({ ok: true });
    return true;
  }

  if (msg?.type === 'OPEN_SIDE_PANEL' && sender.tab?.id != null) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    return false;
  }

  if (msg?.type === 'GET_DOWNLOADED') {
    getDownloadedKeys()
      .then((keys) => sendResponse({ ok: true, keys }))
      .catch(() => sendResponse({ ok: false, keys: [] }));
    return true;
  }

  if (msg?.type === 'GET_HISTORY') {
    getHistoryEntries()
      .then((entries) => sendResponse({ ok: true, entries }))
      .catch(() => sendResponse({ ok: false, entries: [] }));
    return true;
  }

  if (msg?.type === 'REMOVE_HISTORY' && typeof msg.key === 'string') {
    (async () => {
      const map = await readHistoryMap();
      delete map[msg.key];
      await chrome.storage.local.set({ [HISTORY_KEY]: map }).catch(() => {});
      chrome.runtime.sendMessage({ type: 'HISTORY_UPDATED' }).catch(() => {});
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg?.type === 'CLEAR_HISTORY') {
    chrome.storage.local.remove(HISTORY_KEY)
      .then(() => {
        chrome.runtime.sendMessage({ type: 'HISTORY_UPDATED' }).catch(() => {});
        sendResponse({ ok: true });
      })
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg?.type === 'MARK_DOWNLOADED') {
    const video = sanitizeVideo(msg.video, senderPlatform);
    if (video) markDownloaded(video, String(msg.filename || ''));
    sendResponse({ ok: Boolean(video) });
    return true;
  }
  if (msg?.type === 'DOWNLOAD_ONE') {
    downloadVideo(msg.video, senderPlatform)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg?.type === 'DOWNLOAD_COVER') {
    downloadCover(msg.video, senderPlatform)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg?.type === 'DOWNLOAD_BATCH') {
    const list = Array.isArray(msg.videos) ? msg.videos.slice(0, 200) : [];
    (async () => {
      let ok = 0;
      let failed = 0;
      for (let i = 0; i < list.length; i++) {
        try {
          await downloadVideo(list[i], senderPlatform);
          ok++;
        } catch (_) {
          failed++;
        }
        chrome.runtime.sendMessage({
          type: 'BATCH_PROGRESS', done: i + 1, total: list.length, ok, failed
        }).catch(() => {});
        const itemPlatform = list[i]?.platform || senderPlatform;
        const risky = ['instagram', 'linkedin', 'tiktok'].includes(itemPlatform);
        await new Promise((r) => setTimeout(r, risky ? 800 + Math.random() * 1200 : 400 + Math.random() * 600));
      }
      sendResponse({ ok: failed === 0, count: list.length, succeeded: ok, failed });
    })();
    return true;
  }
  return false;
});
