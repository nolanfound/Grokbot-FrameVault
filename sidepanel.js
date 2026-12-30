let currentTabId = null;
let videos = [];
let downloadedKeys = new Set();
const isDownloaded = (v) => downloadedKeys.has(`${v.platform}:${v.id}`);

async function loadDownloaded() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_DOWNLOADED' }).catch(() => null);
  downloadedKeys = new Set(res?.keys || []);
}
const selectedIds = new Set();
let batchRunning = false;

const PLATFORM_NAME = {
  douyin: '抖音', tiktok: 'TikTok', xiaohongshu: '小红书',
  instagram: 'Instagram', linkedin: 'LinkedIn'
};

const listEl = document.getElementById('video-list');
const totalCountEl = document.getElementById('total-count');
const batchBtn = document.getElementById('batch-btn');
const statusEl = document.getElementById('status-line');
const searchInput = document.getElementById('search-input');
const previewBox = document.getElementById('preview-box');
const previewVideo = document.getElementById('preview-video');
const previewTitle = document.getElementById('preview-title');
const settingsPanel = document.getElementById('settings-panel');
const downloadDirInput = document.getElementById('download-dir');
const saveAsCheckbox = document.getElementById('save-as');
const coverWithVideoCheckbox = document.getElementById('cover-with-video');
const captionWithVideoCheckbox = document.getElementById('caption-with-video');
const detailResolveRiskyCheckbox = document.getElementById('detail-resolve-risky');
const showCardButtonCheckbox = document.getElementById('show-card-button');
const showFloatingButtonsCheckbox = document.getElementById('show-floating-buttons');
const downloadCurrentBtn = document.getElementById('download-current-btn');
const saveStatusEl = document.getElementById('save-status');

function setStatus(text, kind = '') {
  statusEl.textContent = text;
  statusEl.className = `status-line ${kind}`;
}

async function loadSettings() {
  const data = await chrome.storage.local.get(['downloadDir', 'saveAs', 'coverWithVideo', 'captionWithVideo', 'detailResolveRisky', 'showCardButton', 'showFloatingButtons']).catch(() => ({}));
  downloadDirInput.value = data.downloadDir || '';
  saveAsCheckbox.checked = Boolean(data.saveAs);
  coverWithVideoCheckbox.checked = Boolean(data.coverWithVideo);
  captionWithVideoCheckbox.checked = Boolean(data.captionWithVideo);
  if (detailResolveRiskyCheckbox) detailResolveRiskyCheckbox.checked = Boolean(data.detailResolveRisky);
  if (showCardButtonCheckbox) showCardButtonCheckbox.checked = data.showCardButton !== false;
  if (showFloatingButtonsCheckbox) showFloatingButtonsCheckbox.checked = Boolean(data.showFloatingButtons);
}

if (detailResolveRiskyCheckbox) {
  detailResolveRiskyCheckbox.addEventListener('change', () => {
    if (!detailResolveRiskyCheckbox.checked) return;
    const confirmed = window.confirm(
      '提醒：这个开关尽量不要开。\n\n' +
      '开启后，影匣会在 Instagram / LinkedIn 上自动请求视频详情来补直链。' +
      '这类自动请求有触发平台风控、甚至封号的风险，账号价值高的话损失会很大。\n\n' +
      '如果你确实要开，我们也做了防封号处理：随机限速（每条间隔 4–10 秒）、' +
      '10 分钟最多 10 条、遇到风控信号立即停止并冷却 2 小时。但这只能降低风险，不能保证不封号。\n\n' +
      '请谨慎使用，用完建议关掉。确定要开启吗？'
    );
    if (!confirmed) detailResolveRiskyCheckbox.checked = false;
  });
}

function syncPreviewOffset() {
  const header = document.querySelector('.header');
  if (!header) return;
  document.documentElement.style.setProperty(
    '--yx-header-offset',
    `${Math.ceil(header.getBoundingClientRect().height)}px`
  );
}

document.getElementById('settings-toggle').addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
  syncPreviewOffset();
});

document.getElementById('save-settings-btn').addEventListener('click', async () => {
  await chrome.storage.local.set({
    downloadDir: downloadDirInput.value.trim(),
    saveAs: saveAsCheckbox.checked,
    coverWithVideo: coverWithVideoCheckbox.checked,
    captionWithVideo: captionWithVideoCheckbox.checked,
    detailResolveRisky: Boolean(detailResolveRiskyCheckbox?.checked),
    showCardButton: showCardButtonCheckbox ? showCardButtonCheckbox.checked : true,
    showFloatingButtons: Boolean(showFloatingButtonsCheckbox?.checked)
  });
  saveStatusEl.textContent = '已保存 ✓';
  setTimeout(() => { saveStatusEl.textContent = ''; }, 1500);
});

loadSettings();
syncPreviewOffset();
window.addEventListener('resize', syncPreviewOffset);
if (typeof ResizeObserver === 'function') {
  const headerEl = document.querySelector('.header');
  if (headerEl) new ResizeObserver(syncPreviewOffset).observe(headerEl);
}

async function getActiveTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

function visibleVideos() {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) return videos;
  return videos.filter((v) =>
    `${v.author || ''} ${v.desc || ''}`.toLowerCase().includes(q)
  );
}

function updateBatchButton() {
  batchBtn.textContent = batchRunning
    ? '批量下载中…'
    : `批量下载 (${selectedIds.size})`;
  batchBtn.disabled = batchRunning || selectedIds.size === 0;
}

function openPreview(video, index) {
  previewTitle.textContent = `#${index + 1} ${video.desc || video.author}`;
  if (!video.url) { setStatus('这条还没有直链，下载时会自动获取，暂不能预览'); return; }
  previewVideo.src = video.url;
  previewBox.classList.remove('hidden');
  previewVideo.play().catch(() => {});
}

document.getElementById('preview-close').addEventListener('click', () => {
  previewVideo.pause();
  previewVideo.removeAttribute('src');
  previewVideo.load();
  previewBox.classList.add('hidden');
});

function formatDuration(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return ` · ${m}:${s}`;
}

function renderList() {
  const shown = visibleVideos();
  totalCountEl.textContent = `${videos.length} 个视频`;

  if (shown.length === 0) {
    listEl.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = videos.length === 0
      ? '暂无捕获的视频。请打开抖音、TikTok、小红书、Instagram 或 LinkedIn 网页版，浏览或播放视频后这里会出现列表。'
      : '没有匹配搜索的视频。';
    listEl.appendChild(empty);
    updateBatchButton();
    return;
  }

  listEl.innerHTML = '';
  shown.forEach((v, index) => {
    const row = document.createElement('div');
    row.className = isDownloaded(v) ? 'item downloaded' : 'item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selectedIds.has(v.id);
    checkbox.setAttribute('aria-label', '选择该视频');
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selectedIds.add(v.id);
      else selectedIds.delete(v.id);
      updateBatchButton();
    });

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'thumb-wrap';
    thumbWrap.title = '点击预览视频';
    thumbWrap.addEventListener('click', () => openPreview(v, index));
    if (v.cover) {
      const img = document.createElement('img');
      img.src = v.cover;
      img.loading = 'lazy';
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      thumbWrap.appendChild(img);
    }
    const playIcon = document.createElement('div');
    playIcon.className = 'thumb-play';
    playIcon.textContent = '▶';
    thumbWrap.appendChild(playIcon);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const author = document.createElement('div');
    author.className = 'author';
    const idxSpan = document.createElement('span');
    idxSpan.className = 'idx';
    idxSpan.textContent = `#${index + 1}`;
    author.appendChild(idxSpan);
    author.appendChild(document.createTextNode(v.author || '未知作者'));
    const tag = document.createElement('span');
    tag.className = 'platform-tag';
    tag.textContent = (PLATFORM_NAME[v.platform] || v.platform || '') + formatDuration(v.duration);
    author.appendChild(tag);
    if (isDownloaded(v)) {
      const doneTag = document.createElement('span');
      doneTag.className = 'done-tag';
      doneTag.textContent = '已下载';
      author.appendChild(doneTag);
    }

    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = v.desc || `视频 ID: ${v.id}`;
    meta.append(author, desc);

    const btn = document.createElement('button');
    btn.className = 'dl-one';
    btn.textContent = '下载';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = v.needsResolve ? '获取直链…' : '下载中…';
      const ready = await resolveIfNeeded(v, 0, 1);
      const res = ready
        ? await chrome.runtime.sendMessage({ type: 'DOWNLOAD_ONE', video: ready }).catch(() => null)
        : null;
      btn.disabled = false;
      btn.textContent = res?.ok ? '已开始 ✓' : '重试';
      setStatus(
        res?.ok ? '已开始下载' : `下载失败：${res?.error || '没拿到直链，请点开播放后再试'}`,
        res?.ok ? 'ok' : 'err'
      );
      setTimeout(() => { btn.textContent = '下载'; }, 2000);
    });

    const actions = document.createElement('div');
    actions.className = 'item-actions';
    actions.appendChild(btn);
    if (v.cover) {
      const coverBtn = document.createElement('button');
      coverBtn.className = 'dl-cover';
      coverBtn.textContent = '封面';
      coverBtn.title = '下载视频封面图';
      coverBtn.addEventListener('click', async () => {
        coverBtn.disabled = true;
        coverBtn.textContent = '下载中…';
        const res = await chrome.runtime
          .sendMessage({ type: 'DOWNLOAD_COVER', video: v })
          .catch(() => null);
        coverBtn.disabled = false;
        coverBtn.textContent = res?.ok ? '已开始 ✓' : '重试';
        setStatus(
          res?.ok ? '封面已开始下载' : `封面下载失败：${res?.error || '请刷新页面后重试'}`,
          res?.ok ? 'ok' : 'err'
        );
        setTimeout(() => { coverBtn.textContent = '封面'; }, 2000);
      });
      actions.appendChild(coverBtn);
    }

    row.append(checkbox, thumbWrap, meta, actions);
    listEl.appendChild(row);
  });

  updateBatchButton();
}

async function loadVideos() {
  currentTabId = await getActiveTabId();
  if (currentTabId == null) return;
  const res = await chrome.runtime
    .sendMessage({ type: 'GET_VIDEOS', tabId: currentTabId })
    .catch(() => null);
  let list = res?.videos || [];
  if (list.length === 0) {
    const pageRes = await chrome.tabs
      .sendMessage(currentTabId, { type: 'GET_PAGE_VIDEOS' })
      .catch(() => null);
    list = pageRes?.videos || [];
  }
  videos = list;
  const validIds = new Set(videos.map((v) => v.id));
  for (const id of Array.from(selectedIds)) {
    if (!validIds.has(id)) selectedIds.delete(id);
  }
  renderList();
}

searchInput.addEventListener('input', renderList);
document.getElementById('refresh-btn').addEventListener('click', loadVideos);

document.getElementById('scroll-btn').addEventListener('click', async () => {
  if (currentTabId == null) currentTabId = await getActiveTabId();
  if (currentTabId != null) {
    chrome.tabs.sendMessage(currentTabId, { type: 'SCROLL_LOAD_MORE' }).catch(() => {});
    setTimeout(loadVideos, 1200);
  }
});

document.getElementById('clear-btn').addEventListener('click', async () => {
  if (currentTabId == null) currentTabId = await getActiveTabId();
  selectedIds.clear();
  videos = [];
  renderList();
  if (currentTabId != null) {
    await chrome.runtime.sendMessage({ type: 'CLEAR_VIDEOS', tabId: currentTabId }).catch(() => {});
  }
  setStatus('列表已清空');
});

document.getElementById('select-all-btn').addEventListener('click', () => {
  const shown = visibleVideos().filter((v) => !isDownloaded(v));
  const allSelected = shown.length > 0 && shown.every((v) => selectedIds.has(v.id));
  if (allSelected) shown.forEach((v) => selectedIds.delete(v.id));
  else shown.forEach((v) => selectedIds.add(v.id));
  renderList();
});


// Placeholders (list data without a stream URL) are resolved one by one
// through the page, paced by the anti-risk queue in inject.js.
async function resolveIfNeeded(video, index, total) {
  if (!video?.needsResolve && video?.url) return video;
  if (currentTabId == null) currentTabId = await getActiveTabId();
  if (currentTabId == null) return null;
  if (total > 1) setStatus(`正在获取直链 ${index + 1}/${total}…`);
  const res = await chrome.tabs
    .sendMessage(currentTabId, { type: 'RESOLVE_VIDEO', id: video.id, detailUrl: video.detailUrl || '' })
    .catch(() => null);
  if (res?.video?.url) {
    const merged = { ...video, ...res.video, needsResolve: false };
    const at = videos.findIndex((v) => v.id === video.id);
    if (at >= 0) videos[at] = merged;
    return merged;
  }
  return null;
}

downloadCurrentBtn?.addEventListener('click', async () => {
  downloadCurrentBtn.disabled = true;
  setStatus('正在识别当前视频…');
  currentTabId = await getActiveTabId();
  if (currentTabId == null) {
    downloadCurrentBtn.disabled = false;
    setStatus('暂未捕获到当前视频，请播放视频或刷新页面后重试', 'err');
    return;
  }
  const pageRes = await chrome.tabs
    .sendMessage(currentTabId, { type: 'GET_ACTIVE_VIDEO' })
    .catch(() => null);
  const video = pageRes?.video || null;
  if (!video) {
    downloadCurrentBtn.disabled = false;
    setStatus('暂未捕获到当前视频，请播放视频或刷新页面后重试', 'err');
    return;
  }
  const ready = await resolveIfNeeded(video, 0, 1);
  const res = ready
    ? await chrome.runtime.sendMessage({ type: 'DOWNLOAD_ONE', video: ready }).catch(() => null)
    : null;
  downloadCurrentBtn.disabled = false;
  setStatus(
    res?.ok ? '已开始下载' : `下载失败：${res?.error || '没拿到直链，请点开播放后再试'}`,
    res?.ok ? 'ok' : 'err'
  );
  if (res?.ok) {
    await loadDownloaded();
    renderList();
  }
});

batchBtn.addEventListener('click', async () => {
  const selected = videos.filter((v) => selectedIds.has(v.id));
  const chosen = selected.filter((v) => !isDownloaded(v));
  const skipped = selected.length - chosen.length;
  if (batchRunning) return;
  if (chosen.length === 0) {
    setStatus(skipped > 0 ? '所选视频都已下载过，已全部跳过' : '请先勾选要下载的视频');
    return;
  }
  batchRunning = true;
  updateBatchButton();
  const readyList = [];
  let resolveFailed = 0;
  for (let i = 0; i < chosen.length; i++) {
    const ready = await resolveIfNeeded(chosen[i], i, chosen.length);
    if (ready) readyList.push(ready);
    else resolveFailed++;
  }
  setStatus(`批量下载中 0/${readyList.length}…`);
  const res = readyList.length
    ? await chrome.runtime.sendMessage({ type: 'DOWNLOAD_BATCH', videos: readyList }).catch(() => null)
    : { succeeded: 0, failed: 0 };
  batchRunning = false;
  updateBatchButton();
  if (res) {
    setStatus(
      `批量下载完成：成功 ${res.succeeded}，失败 ${res.failed + resolveFailed}${resolveFailed ? `（其中 ${resolveFailed} 条没拿到直链）` : ''}${skipped ? `，跳过已下载 ${skipped}` : ''}`,
      res.failed + resolveFailed === 0 ? 'ok' : 'err'
    );
  } else {
    setStatus('批量下载失败，请重试', 'err');
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'VIDEOS_UPDATED' && msg.tabId === currentTabId) loadVideos();
  if (msg?.type === 'HISTORY_UPDATED') {
    loadDownloaded().then(renderList);
    if (historyMode) renderHistory();
  }
  if (msg?.type === 'BATCH_PROGRESS' && batchRunning) {
    setStatus(`批量下载中 ${msg.done}/${msg.total}（成功 ${msg.ok}，失败 ${msg.failed}）`);
  }
});

document.getElementById('clear-history-btn').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'CLEAR_HISTORY' }).catch(() => {});
  downloadedKeys = new Set();
  renderList();
  setStatus('已下载记录已清除', 'ok');
});

chrome.tabs.onActivated.addListener(() => {
  setStatus('');
  loadVideos();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === currentTabId && (changeInfo.status === 'loading' || changeInfo.url)) {
    setStatus('');
    loadVideos();
  }
});
loadDownloaded().then(loadVideos);


// ---- download history view ----
let historyMode = false;
const historyListEl = document.getElementById('history-list');

function setHistoryMode(on) {
  historyMode = on;
  document.getElementById('tab-list').classList.toggle('active', !on);
  document.getElementById('tab-history').classList.toggle('active', on);
  listEl.classList.toggle('hidden', on);
  historyListEl.classList.toggle('hidden', !on);
  document.querySelectorAll('.actions-row').forEach((el) => el.classList.toggle('hidden', on));
  if (on) renderHistory();
}

async function renderHistory() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_HISTORY' }).catch(() => null);
  const q = (searchInput.value || '').trim().toLowerCase();
  const entries = (res?.entries || []).filter((e) =>
    !q || `${e.author} ${e.desc} ${e.filename}`.toLowerCase().includes(q)
  );
  historyListEl.innerHTML = '';
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = q ? '没有匹配的下载记录。' : '暂无下载记录。下载过的视频会出现在这里，带封面缩略图。';
    historyListEl.appendChild(empty);
    return;
  }
  entries.forEach((e) => {
    const row = document.createElement('div');
    row.className = 'item';
    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'thumb-wrap';
    if (e.cover) {
      const img = document.createElement('img');
      img.src = e.cover;
      img.loading = 'lazy';
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      thumbWrap.appendChild(img);
    }
    const meta = document.createElement('div');
    meta.className = 'meta';
    const author = document.createElement('div');
    author.className = 'author';
    author.appendChild(document.createTextNode(e.author || '未知作者'));
    const tag = document.createElement('span');
    tag.className = 'platform-tag';
    tag.textContent = PLATFORM_NAME[e.platform] || e.platform;
    author.appendChild(tag);
    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = e.desc || `视频 ID: ${e.id}`;
    const when = document.createElement('div');
    when.className = 'history-when';
    when.textContent = e.t
      ? `下载于 ${new Date(e.t).toLocaleString('zh-CN', { hour12: false })}${e.filename ? ` · ${e.filename}` : ''}`
      : e.filename || '';
    meta.append(author, desc, when);
    const actions = document.createElement('div');
    actions.className = 'item-actions';
    if (e.pageUrl) {
      const openBtn = document.createElement('button');
      openBtn.className = 'dl-cover';
      openBtn.textContent = '原链接';
      openBtn.addEventListener('click', () => chrome.tabs.create({ url: e.pageUrl }));
      actions.appendChild(openBtn);
    }
    const delBtn = document.createElement('button');
    delBtn.className = 'dl-cover';
    delBtn.textContent = '删记录';
    delBtn.title = '删除这条记录后，该视频可再次批量下载';
    delBtn.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({ type: 'REMOVE_HISTORY', key: e.key }).catch(() => {});
      loadDownloaded().then(() => { renderList(); renderHistory(); });
    });
    actions.appendChild(delBtn);
    row.append(thumbWrap, meta, actions);
    historyListEl.appendChild(row);
  });
}

document.getElementById('tab-list').addEventListener('click', () => setHistoryMode(false));
document.getElementById('tab-history').addEventListener('click', () => setHistoryMode(true));
searchInput.addEventListener('input', () => { if (historyMode) renderHistory(); });
