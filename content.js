(() => {
  const capturedMap = new Map();
  const pendingResolvers = new Map();
  let resolveSeq = 1;

  const ARROW_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>`;
  const CHECK_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>`;
  const ERR_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>`;

  function getFallbackAuthor() {
    const title = document.title || '';
    const cleaned = title.replace(/\s*[-–—]\s*抖音.*$/, '').replace(/的抖音$/, '').trim();
    return cleaned || 'douyin_author';
  }

  function syncToBackground(videos) {
    if (!videos || videos.length === 0) return;
    chrome.runtime.sendMessage({ type: 'ADD_VIDEOS', videos }).catch(() => {});
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;

    if (event.data?.type === 'DY_DL_RESET') {
      capturedMap.clear();
      updateBadgeCount();
      decorateVideoCards();
      chrome.runtime.sendMessage({ type: 'RESET_VIDEOS' }).catch(() => {});
      return;
    }

    if (event.data?.type === 'DY_DL_RESOLVED') {
      const { awemeId, resolveId, video } = event.data;
      const key = resolveId || awemeId;
      const resolver = pendingResolvers.get(key) || (awemeId && pendingResolvers.get(awemeId));
      if (resolver) {
        pendingResolvers.delete(key);
        if (awemeId) pendingResolvers.delete(awemeId);
        if (video?.id && video?.url) {
          capturedMap.set(video.id, video);
          syncToBackground([video]);
          updateBadgeCount();
        }
        resolver(video || null);
      }
      return;
    }

    if (event.data?.type !== 'DY_DL_VIDEOS') return;
    const incoming = event.data.videos || [];
    const added = [];
    for (const v of incoming) {
      if (!v?.id || !v?.url) continue;
      capturedMap.set(v.id, v);
      added.push(v);
    }
    if (added.length > 0) {
      syncToBackground(added);
      updateBadgeCount();
      decorateVideoCards();
    }
  });

  function resolveVideoOnDemand(targetEl, awemeId = null) {
    if (awemeId && capturedMap.has(awemeId)) {
      return Promise.resolve(capturedMap.get(awemeId));
    }

    const resolveId = `r_${resolveSeq++}`;
    if (targetEl) {
      targetEl.setAttribute('data-dy-dl-resolve-id', resolveId);
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingResolvers.delete(resolveId);
        if (targetEl) targetEl.removeAttribute('data-dy-dl-resolve-id');
        resolve(null);
      }, 1500);

      pendingResolvers.set(resolveId, (video) => {
        clearTimeout(timer);
        if (targetEl) targetEl.removeAttribute('data-dy-dl-resolve-id');
        resolve(video);
      });

      window.postMessage({ type: 'DY_DL_RESOLVE', awemeId, resolveId }, '*');
    });
  }

  function extractAwemeIdFromHref(href) {
    if (!href) return null;
    const videoMatch = href.match(/\/video\/(\d+)/);
    if (videoMatch) return videoMatch[1];
    const modalMatch = href.match(/[?&]modal_id=(\d+)/);
    if (modalMatch) return modalMatch[1];
    return null;
  }

  function attachButton(containerEl, awemeId = null) {
    if (!containerEl || containerEl.querySelector(':scope > .dy-card-dl-btn')) return;

    const computedPos = window.getComputedStyle(containerEl).position;
    if (computedPos === 'static') {
      containerEl.style.position = 'relative';
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dy-card-dl-btn';
    if (awemeId) btn.dataset.awemeId = awemeId;
    btn.innerHTML = ARROW_SVG;
    btn.title = '下载该视频';

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      let video = await resolveVideoOnDemand(containerEl, awemeId);
      if (!video) {
        const videoEl = containerEl.querySelector('video');
        const src = videoEl?.currentSrc || videoEl?.src;
        if (src && !src.startsWith('blob:')) {
          video = {
            id: awemeId || `dom_${Date.now()}`,
            author: getFallbackAuthor(),
            desc: document.title,
            url: src
          };
        }
      }

      if (!video) {
        btn.innerHTML = ERR_SVG;
        setTimeout(() => {
          btn.innerHTML = ARROW_SVG;
        }, 1500);
        return;
      }

      const res = await chrome.runtime.sendMessage({ type: 'DOWNLOAD_ONE', video }).catch(() => null);
      btn.innerHTML = res?.ok ? CHECK_SVG : ERR_SVG;
      setTimeout(() => {
        btn.innerHTML = ARROW_SVG;
      }, 1500);
    });

    containerEl.appendChild(btn);
  }

  function decorateVideoCards() {
    // 1. Standard <a> video cards (Douyin profile/search, TikTok cards)
    const links = document.querySelectorAll('a[href*="/video/"], a[href*="modal_id="]');
    for (const link of links) {
      const awemeId = extractAwemeIdFromHref(link.getAttribute('href'));
      if (!awemeId) continue;
      const rect = link.getBoundingClientRect();
      if (rect.width < 90 || rect.height < 90) continue;
      attachButton(link, awemeId);
    }

    // 2. Inline <video> players (e.g. /jingxuan hero player or feed player)
    const videoEls = document.querySelectorAll('video');
    for (const v of videoEls) {
      const rect = v.getBoundingClientRect();
      if (rect.width < 150 || rect.height < 120) continue;
      const wrapper = v.parentElement;
      if (wrapper && !wrapper.closest('#dy-dl-floating')) {
        attachButton(wrapper, null);
      }
    }

    // 3. Cover <img> cards without <a> links (e.g. /jingxuan grid cards)
    const imgs = document.querySelectorAll('main img, [class*="feed"] img, [class*="card"] img, [class*="video"] img');
    for (const img of imgs) {
      if (img.closest('a[href*="/video/"], a[href*="modal_id="], header, nav')) continue;
      const rect = img.getBoundingClientRect();
      if (rect.width < 150 || rect.height < 100) continue;
      // Skip user avatars (usually square & small)
      if (rect.width <= 100 && Math.abs(rect.width - rect.height) < 10) continue;
      const wrapper = img.parentElement;
      if (wrapper && wrapper.getBoundingClientRect().height >= 100) {
        attachButton(wrapper, null);
      }
    }
  }

  let decorateTimer = null;
  function scheduleDecorate() {
    if (decorateTimer) return;
    decorateTimer = setTimeout(() => {
      decorateTimer = null;
      decorateVideoCards();
    }, 250);
  }

  function getActiveVideoFromDOM() {
    const videos = Array.from(document.querySelectorAll('video'));
    const visible = videos.find((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 100 && rect.height > 100 && rect.bottom > 0 && rect.top < window.innerHeight;
    });
    const target = visible || videos[0];
    if (!target) return null;

    const match = location.pathname.match(/\/video\/(\d+)/);
    if (match && capturedMap.has(match[1])) {
      return capturedMap.get(match[1]);
    }

    const src = target.currentSrc || target.src;
    if (src && !src.startsWith('blob:')) {
      return {
        id: match?.[1] || `dom_${Date.now()}`,
        author: getFallbackAuthor(),
        desc: document.title,
        url: src
      };
    }

    const all = Array.from(capturedMap.values());
    return all.length > 0 ? all[all.length - 1] : null;
  }

  const container = document.createElement('div');
  container.id = 'dy-dl-floating';
  container.innerHTML = `
    <button id="dy-dl-single-btn" title="下载当前正在播放的视频">下载当前视频</button>
    <button id="dy-dl-panel-btn" title="打开侧边栏批量下载">批量列表 (<span id="dy-dl-count">0</span>)</button>
  `;

  function mountUI() {
    if (!document.body) return;
    if (!document.getElementById('dy-dl-floating')) {
      document.body.appendChild(container);

      document.getElementById('dy-dl-single-btn').addEventListener('click', () => {
        const video = getActiveVideoFromDOM();
        if (!video) {
          alert('暂未捕获到当前视频地址，请播放视频或刷新页面后重试。');
          return;
        }
        chrome.runtime.sendMessage({ type: 'DOWNLOAD_ONE', video });
      });

      document.getElementById('dy-dl-panel-btn').addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' });
      });
    }

    decorateVideoCards();

    const observer = new MutationObserver(scheduleDecorate);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', scheduleDecorate, { passive: true });
  }

  function updateBadgeCount() {
    const el = document.getElementById('dy-dl-count');
    if (el) el.textContent = String(capturedMap.size);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'GET_PAGE_VIDEOS') {
      sendResponse({ videos: Array.from(capturedMap.values()) });
      return true;
    }
    if (msg?.type === 'SCROLL_LOAD_MORE') {
      window.scrollBy({ top: window.innerHeight * 1.5, behavior: 'smooth' });
      sendResponse({ ok: true });
      return true;
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUI);
  } else {
    mountUI();
  }
})();
