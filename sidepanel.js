let currentTabId = null;
let videos = [];
const selectedIds = new Set();

const listEl = document.getElementById('video-list');
const totalCountEl = document.getElementById('total-count');
const batchBtn = document.getElementById('batch-btn');
const previewBox = document.getElementById('preview-box');
const previewVideo = document.getElementById('preview-video');
const previewTitle = document.getElementById('preview-title');
const settingsPanel = document.getElementById('settings-panel');
const downloadDirInput = document.getElementById('download-dir');
const saveAsCheckbox = document.getElementById('save-as');
const saveStatusEl = document.getElementById('save-status');

async function loadSettings() {
  const data = await chrome.storage.local.get(['downloadDir', 'saveAs']).catch(() => ({}));
  downloadDirInput.value = data.downloadDir || '';
  saveAsCheckbox.checked = Boolean(data.saveAs);
}

document.getElementById('settings-toggle').addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

document.getElementById('save-settings-btn').addEventListener('click', async () => {
  await chrome.storage.local.set({
    downloadDir: downloadDirInput.value.trim(),
    saveAs: saveAsCheckbox.checked
  });
  saveStatusEl.textContent = '已保存 ✓';
  setTimeout(() => {
    saveStatusEl.textContent = '';
  }, 1500);
});

loadSettings();

async function getActiveTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

function updateBatchButton() {
  batchBtn.textContent = `批量下载 (${selectedIds.size})`;
}

function openPreview(video, index) {
  previewTitle.textContent = `#${index + 1} ${video.desc || video.author}`;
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

function renderList() {
  totalCountEl.textContent = `${videos.length} 个视频`;

  if (videos.length === 0) {
    listEl.innerHTML = '<div class="empty">暂无捕获的视频，请在抖音页面浏览、播放或下滑加载更多作品。</div>';
    updateBatchButton();
    return;
  }

  listEl.innerHTML = '';
  videos.forEach((v, index) => {
    const row = document.createElement('div');
    row.className = 'item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selectedIds.has(v.id);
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

    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = v.desc || `视频 ID: ${v.id}`;

    meta.appendChild(author);
    meta.appendChild(desc);

    const btn = document.createElement('button');
    btn.className = 'dl-one';
    btn.textContent = '下载';
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'DOWNLOAD_ONE', video: v });
    });

    row.appendChild(checkbox);
    row.appendChild(thumbWrap);
    row.appendChild(meta);
    row.appendChild(btn);
    listEl.appendChild(row);
  });

  updateBatchButton();
}

async function loadVideos() {
  currentTabId = await getActiveTabId();
  if (currentTabId == null) return;

  const res = await chrome.runtime.sendMessage({ type: 'GET_VIDEOS', tabId: currentTabId }).catch(() => null);
  let list = res?.videos || [];

  if (list.length === 0) {
    const pageRes = await chrome.tabs.sendMessage(currentTabId, { type: 'GET_PAGE_VIDEOS' }).catch(() => null);
    list = pageRes?.videos || [];
  }

  videos = list;
  const validIds = new Set(videos.map((v) => v.id));
  for (const id of Array.from(selectedIds)) {
    if (!validIds.has(id)) selectedIds.delete(id);
  }
  renderList();
}

document.getElementById('refresh-btn').addEventListener('click', loadVideos);

document.getElementById('scroll-btn').addEventListener('click', async () => {
  if (currentTabId == null) currentTabId = await getActiveTabId();
  if (currentTabId != null) {
    chrome.tabs.sendMessage(currentTabId, { type: 'SCROLL_LOAD_MORE' }).catch(() => {});
  }
});

document.getElementById('select-all-btn').addEventListener('click', () => {
  if (selectedIds.size === videos.length) {
    selectedIds.clear();
  } else {
    videos.forEach((v) => selectedIds.add(v.id));
  }
  renderList();
});

batchBtn.addEventListener('click', () => {
  const chosen = videos.filter((v) => selectedIds.has(v.id));
  if (chosen.length === 0) return;
  chrome.runtime.sendMessage({ type: 'DOWNLOAD_BATCH', videos: chosen });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'VIDEOS_UPDATED' && msg.tabId === currentTabId) {
    loadVideos();
  }
});

chrome.tabs.onActivated.addListener(loadVideos);
loadVideos();
