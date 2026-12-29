(() => {
  const host = location.hostname;
  const platform =
    host === 'x.com' || host.endsWith('.x.com') || host.endsWith('twitter.com') ? 'x'
    : host.endsWith('instagram.com') ? 'instagram'
    : host.endsWith('facebook.com') ? 'facebook'
    : host.endsWith('linkedin.com') ? 'linkedin'
    : host.endsWith('xiaohongshu.com') ? 'xiaohongshu'
    : host.includes('tiktok.com') ? 'tiktok'
    : 'douyin';
  const platformName = {
    douyin: '抖音', tiktok: 'TikTok', xiaohongshu: '小红书',
    x: 'X', instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn'
  }[platform];

  const capturedMap = new Map();
  const isTopFrame = window.top === window.self;
  const pendingResolvers = new Map();
  let resolveSeq = 1;

  const ARROW_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>`;
  const CHECK_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>`;
  const ERR_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>`;

  function getFallbackAuthor() {
    const title = document.title || '';
    const cleaned = title
      .replace(/\s*[-–—]\s*(抖音|TikTok|小红书|X|Instagram|Facebook|LinkedIn).*$/i, '')
      .replace(/的(抖音|小红书)$/, '')
      .trim();
    return cleaned || `${platform}_author`;
  }

  // After the extension is reloaded/updated, content scripts in already
  // open pages lose their context and chrome.runtime access throws
  // synchronously. Never let that surface as an extension error.
  function safeSend(msg) {
    try {
      const p = chrome.runtime.sendMessage(msg);
      if (p && typeof p.catch === 'function') p.catch(() => {});
      return p;
    } catch (_) {
      return Promise.resolve(null);
    }
  }

  function syncToBackground(videos) {
    if (!videos || videos.length === 0) return;
    safeSend({ type: 'ADD_VIDEOS', videos });
  }

  let toastTimer = null;
  function toast(text) {
    let el = document.getElementById('yx-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'yx-toast';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;

    if (event.data?.type === 'YX_RESET') {
      capturedMap.clear();
      updateBadgeCount();
      safeSend({ type: 'RESET_VIDEOS' });
      scheduleDecorate();
      return;
    }

    if (event.data?.type === 'YX_RESOLVED') {
      const { awemeId, resolveId, video, error } = event.data;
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
        resolver(video || null, error || null);
      }
      return;
    }

    if (event.data?.type !== 'YX_VIDEOS') return;
    const added = [];
    for (const v of event.data.videos || []) {
      if (!v?.id || (!v?.url && !v?.needsResolve)) continue;
      const prev = capturedMap.get(v.id);
      if (prev?.url && v.needsResolve) continue;
      capturedMap.set(v.id, v);
      added.push(v);
    }
    if (added.length > 0) {
      syncToBackground(added);
      if (!isTopFrame) {
        try { window.parent.postMessage({ type: 'YX_FRAME_VIDEOS', videos: added }, location.origin); } catch (_) {}
      }
      updateBadgeCount();
      scheduleDecorate();
    }
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.type !== 'YX_FRAME_VIDEOS') return;
    for (const v of event.data.videos || []) {
      if (v?.id && v?.url) capturedMap.set(v.id, v);
    }
    updateBadgeCount();
  });

  // Last resort: really open the detail page in a hidden frame and let the
  // normal capture pipeline (API hook + SSR scan) pick the stream up.
  function resolveViaHiddenFrame(awemeId, detailUrl) {
    if (!isTopFrame || !awemeId || !detailUrl) return Promise.resolve(null);
    return new Promise((resolve) => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;left:-10px;top:-10px;';
      frame.src = detailUrl;
      document.body.appendChild(frame);
      const started = Date.now();
      const timer = setInterval(() => {
        const hit = capturedMap.get(awemeId);
        if (hit?.url) {
          clearInterval(timer);
          frame.remove();
          resolve(hit);
        } else if (Date.now() - started > 15000) {
          clearInterval(timer);
          frame.remove();
          resolve(null);
        }
      }, 400);
    });
  }

  function resolveVideoOnDemand(targetEl, awemeId = null, detailUrl = null, explicit = false) {
    const cached = awemeId ? capturedMap.get(awemeId) : null;
    if (cached?.url) return Promise.resolve(cached);
    const resolveId = `r_${resolveSeq++}`;
    if (targetEl) targetEl.setAttribute('data-yx-resolve-id', resolveId);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingResolvers.delete(resolveId);
        if (targetEl) targetEl.removeAttribute('data-yx-resolve-id');
        resolve(null);
      }, 15000);
      pendingResolvers.set(resolveId, (video, error) => {
        clearTimeout(timer);
        if (targetEl) targetEl.removeAttribute('data-yx-resolve-id');
        if (!video && error) resolveVideoOnDemand.lastError = error;
        resolve(video);
      });
      Promise.resolve()
        .then(() => chrome.storage.local.get(['detailResolveRisky']))
        .catch(() => ({}))
        .then((data) => {
        window.postMessage(
          { type: 'YX_RESOLVE', awemeId, resolveId, detailUrl, allowDetail: Boolean(data?.detailResolveRisky) || explicit },
          location.origin
        );
      });
    });
  }

  function extractIdFromHref(href) {
    if (!href) return null;
    const patterns = platform === 'xiaohongshu'
      ? [/\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/i]
      : platform === 'x'
        ? [/\/status\/(\d+)/]
        : platform === 'instagram'
          ? [/\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/]
          : platform === 'facebook'
            ? [/\/videos\/(\d+)/, /\/reel\/(\d+)/, /[?&]v=(\d+)/]
            : platform === 'linkedin'
              ? [/activity[:-](\d{10,})/, /\/posts\/[^/?#]*-(\d{10,})-/]
              : [/\/video\/(\d+)/, /[?&]modal_id=(\d+)/];
    for (const re of patterns) {
      const m = href.match(re);
      if (m) return m[1];
    }
    return null;
  }

  function currentPageId() {
    return extractIdFromHref(location.pathname + location.search);
  }


  // Facebook/Instagram: download via page-context blob + anchor click.
  // chrome.downloads kept renaming/failing these; the anchor path lets
  // us pin filename and MIME type ourselves.
  async function downloadViaAnchor(video) {
    const candidates = [video.url, ...(video.urls || [])].filter(Boolean);
    for (const url of [...new Set(candidates)]) {
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) continue;
        const blob = await res.blob();
        const type = (blob.type || '').toLowerCase();
        if (type.startsWith('text/') || blob.size <= 10240) continue;
        const typed = new Blob([blob], { type: 'video/mp4' });
        const objectUrl = URL.createObjectURL(typed);
        const author = String(video.author || 'author').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 40);
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = `${platform}_${author}_${Math.random().toString(36).slice(2, 8)}.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
        safeSend({ type: 'MARK_DOWNLOADED', video, filename: a.download });
        return true;
      } catch (_) {}
    }
    return false;
  }

  async function downloadWithFeedback(video, btn) {
    if (btn) btn.disabled = true;
    if (platform === 'facebook' || platform === 'instagram') {
      const okAnchor = await downloadViaAnchor(video);
      if (btn) {
        btn.innerHTML = okAnchor ? CHECK_SVG : ERR_SVG;
        setTimeout(() => { btn.innerHTML = ARROW_SVG; btn.disabled = false; }, 1500);
      }
      toast(okAnchor ? '已开始下载' : '下载失败：直链抓取失败，请刷新页面后重试');
      return okAnchor;
    }
    const res = await safeSend({ type: 'DOWNLOAD_ONE', video }).catch(() => null);
    if (btn) {
      btn.innerHTML = res?.ok ? CHECK_SVG : ERR_SVG;
      setTimeout(() => {
        btn.innerHTML = ARROW_SVG;
        btn.disabled = false;
      }, 1500);
    }
    toast(res?.ok ? '已开始下载' : `下载失败：${res?.error || '请刷新页面后重试'}`);
    return Boolean(res?.ok);
  }

  function attachButton(containerEl, awemeId = null, detailUrl = null) {
    if (!containerEl || containerEl.querySelector(':scope > .yx-card-dl-btn')) return;
    if (window.getComputedStyle(containerEl).position === 'static') {
      containerEl.style.position = 'relative';
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'yx-card-dl-btn';
    if (awemeId) btn.dataset.awemeId = awemeId;
    btn.innerHTML = ARROW_SVG;
    btn.title = '影匣：下载该视频';
    btn.setAttribute('aria-label', '下载该视频');

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      toast('正在获取视频链接…');
      let effectiveId = awemeId;
      let effectiveDetail = detailUrl;
      if (!effectiveId) {
        const post = containerEl.closest('article, [role="article"]') || containerEl.parentElement;
        const found = post ? findCardLink(post) : null;
        if (found) { effectiveId = found.id; effectiveDetail = found.href; }
      }
      const cachedHit = effectiveId ? capturedMap.get(effectiveId) : null;
      let video = cachedHit?.url
        ? cachedHit
        : await resolveVideoOnDemand(containerEl, effectiveId, effectiveDetail, true);
      if (!video?.url && platform !== 'instagram') video = await resolveViaHiddenFrame(effectiveId, effectiveDetail) || video;
      if (!video) {
        const videoEl = containerEl.querySelector('video');
        const src = videoEl?.currentSrc || videoEl?.src;
        if (src && src.startsWith('https://')) {
          video = {
            id: effectiveId || `dom_${Date.now()}`,
            platform,
            author: getFallbackAuthor(),
            desc: document.title,
            url: src,
            urls: [src]
          };
        }
      }
      if (!video) {
        btn.innerHTML = ERR_SVG;
        setTimeout(() => { btn.innerHTML = ARROW_SVG; }, 1500);
        const err = resolveVideoOnDemand.lastError;
        resolveVideoOnDemand.lastError = null;
        toast(
          err === 'disabled' ? '该平台自动补直链默认关闭（防封号），可在侧边栏设置里开启，或点开播放后下载'
          : err === 'risk' ? '平台触发了风控，已暂停自动获取，请稍后再试或点开播放下载'
          : err === 'cap' ? '短时间获取太多，已暂停自动获取，过几分钟再试'
          : err === 'cooldown' ? '自动获取冷却中，请稍后再试或点开播放下载'
          : '没拿到该视频链接，请点开播放后再试。进入到作者主页可批量下载。'
        );
        return;
      }
      await downloadWithFeedback(video, btn);
    });
    containerEl.appendChild(btn);
  }

  function looksLikeVideoCard(link) {
    const href = link.getAttribute('href') || '';
    const id = extractIdFromHref(href);
    if (id && capturedMap.has(id)) return true;
    if (platform === 'facebook') return true;
    if (platform === 'x') return false; // handled via <article> video scan
    if (platform === 'instagram' && /\/reel\//.test(href)) return true;
    if (!['xiaohongshu', 'instagram', 'linkedin'].includes(platform)) return true;
    const card = link.closest(
      'section, article, [class*="note-item"], [class*="noteItem"], [class*="feed-shared"]'
    ) || link;
    if (card.querySelector('video')) return true;
    // Xiaohongshu author profile grid: cards often carry no play icon or
    // duration text in the DOM, so the heuristics below miss real videos.
    // On a profile page the user is there to batch-download; show the
    // button and let image notes fail gracefully on click.
    if (platform === 'xiaohongshu' && location.pathname.startsWith('/user/profile/')) return true;
    if (card.querySelector('[class*="play-icon"], [class*="playIcon"], [class*="video-icon"], [class*="play"], [aria-label*="Video"], [aria-label*="视频"]')) return true;
    return /\b\d{1,2}:\d{2}\b/.test(card.textContent || '');
  }

  const CARD_LINK_SELECTORS = {
    xiaohongshu: 'a[href*="/explore/"], a[href*="/discovery/item/"]',
    x: 'a[href*="/status/"]',
    instagram: 'a[href*="/reel/"], a[href*="/p/"]',
    facebook: 'a[href*="/watch"], a[href*="/reel/"], a[href*="/videos/"]',
    linkedin: 'a[href*="/posts/"], a[href*="/feed/update/"]'
  };

  function findCardLink(containerEl) {
    const selector = CARD_LINK_SELECTORS[platform];
    if (!selector || !containerEl?.querySelectorAll) return null;
    for (const link of containerEl.querySelectorAll(selector)) {
      const id = extractIdFromHref(link.getAttribute('href'));
      if (id) return { id, href: link.href };
    }
    return null;
  }

  let showCardButton = true;
  function applyCardButtonSetting() {
    document.documentElement.classList.toggle('yx-hide-card-btn', !showCardButton);
  }
  try {
    chrome.storage.local.get(['showCardButton']).then((data) => {
      showCardButton = data?.showCardButton !== false;
      applyCardButtonSetting();
      if (showCardButton) scheduleDecorate();
    }).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.showCardButton) return;
      showCardButton = changes.showCardButton.newValue !== false;
      applyCardButtonSetting();
      if (showCardButton) scheduleDecorate();
    });
  } catch (_) {}

  // Xiaohongshu author profile: list payloads may carry no stream and the
  // API may not even fire on first load (SSR). Build placeholders straight
  // from the visible cards so batch download always has something to work
  // with; streams are resolved on download.
  let domCollectTimer = null;
  function collectDomPlaceholders() {
    const isXhsProfile = platform === 'xiaohongshu' && location.pathname.startsWith('/user/profile/');
    const isFb = platform === 'facebook';
    if (!isXhsProfile && !isFb) return;
    const author = (isFb
      ? (document.title || '').replace(/\s*[|·-]\s*Facebook.*$/i, '').trim()
      : document.querySelector('.user-name, [class*="userName"], h1')?.textContent?.trim()) ||
      (isFb ? 'facebook_author' : 'xiaohongshu_author');
    const found = [];
    const selector = isFb
      ? 'a[href*="/reel/"], a[href*="/videos/"]'
      : 'a[href*="/explore/"], a[href*="/discovery/item/"]';
    document.querySelectorAll(selector).forEach((link) => {
      const href = link.getAttribute('href') || '';
      const id = extractIdFromHref(href);
      if (!id || capturedMap.has(id)) return;
      const card = link.closest('section, [class*="note-item"], [class*="noteItem"]') || link;
      const img = card.querySelector('img') || link.querySelector('img');
      const title = card.querySelector('[class*="title"], [class*="desc"]')?.textContent?.trim() ||
        link.getAttribute('aria-label') || '';
      const video = {
        id, platform, author, desc: title.slice(0, 200),
        cover: img?.src || '', createTime: null, duration: null,
        pageUrl: isFb
          ? `https://www.facebook.com/reel/${id}`
          : `https://www.xiaohongshu.com/explore/${id}`,
        detailUrl: new URL(href, location.origin).href,
        url: '', urls: [], needsResolve: true
      };
      capturedMap.set(id, video);
      found.push(video);
    });
    if (found.length) {
      updateBadgeCount();
      syncToBackground(found);
      scheduleDecorate();
    }
  }
  function scheduleDomCollect() {
    clearTimeout(domCollectTimer);
    domCollectTimer = setTimeout(collectDomPlaceholders, 600);
  }

  function decorateVideoCards() {
    if (!showCardButton) return;
    // Xiaohongshu: no card buttons by design; download from the side panel.
    if (platform === 'xiaohongshu') return;
    const linkSelector = CARD_LINK_SELECTORS[platform] ||
      'a[href*="/video/"], a[href*="modal_id="]';
    for (const link of document.querySelectorAll(linkSelector)) {
      const awemeId = extractIdFromHref(link.getAttribute('href'));
      if (!awemeId && platform !== 'facebook' && platform !== 'linkedin') continue;
      if (!looksLikeVideoCard(link)) continue;
      // Xiaohongshu profile cards: the link may be a small title link while
      // the cover lives in the card container. Attach to the card and
      // measure that instead.
      const card = platform === 'xiaohongshu'
        ? link.closest('section, [class*="note-item"], [class*="noteItem"]')
        : platform === 'tiktok' || platform === 'douyin'
          ? link.closest('[data-e2e*="item"], [class*="ItemContainer"], [class*="item-container"], li')
          : platform === 'instagram'
            ? link.closest('article, [role="article"]') || link.parentElement
            : null;
      const target = card || link;
      const rect = target.getBoundingClientRect();
      if (rect.width < 90 || rect.height < 90) continue;
      attachButton(target, awemeId, link.href);
    }

    for (const v of document.querySelectorAll('video')) {
      const rect = v.getBoundingClientRect();
      if (rect.width < 150 || rect.height < 120) continue;
      const wrapper = v.parentElement;
      if (!wrapper || wrapper.closest('#yx-floating')) continue;
      // On feed pages (X/IG/FB/LinkedIn) the post container holds the
      // permalink; use it so the button resolves the right video.
      const post = v.closest(
        'article, [role="article"], [data-urn], [class*="feed-shared-update"]'
      );
      const cardLink = post ? findCardLink(post) : null;
      attachButton(
        wrapper,
        cardLink?.id || currentPageId(),
        cardLink?.href || null
      );
    }
  }

  let decorateTimer = null;
  function scheduleDecorate() {
    scheduleDomCollect();
    if (decorateTimer) return;
    decorateTimer = setTimeout(() => {
      decorateTimer = null;
      decorateVideoCards();
    }, 350);
  }

  async function getActiveVideo() {
    const pageId = currentPageId();
    if (pageId && capturedMap.has(pageId)) return capturedMap.get(pageId);

    const videos = Array.from(document.querySelectorAll('video'));
    const visible = videos
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 100 && rect.height > 100 && rect.bottom > 0 && rect.top < window.innerHeight)
      .sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height)[0]?.el;

    const resolved = await resolveVideoOnDemand(visible?.parentElement || null, pageId, null, true);
    if (resolved) return resolved;

    const src = visible?.currentSrc || visible?.src;
    if (src && src.startsWith('https://')) {
      return {
        id: pageId || `dom_${Date.now()}`,
        platform,
        author: getFallbackAuthor(),
        desc: document.title,
        url: src,
        urls: [src]
      };
    }
    // Feed pages: the most recently captured item is usually the one on
    // screen, but only trust it when nothing else identifies the video.
    const all = Array.from(capturedMap.values());
    return all.length === 1 ? all[0] : null;
  }

  const container = document.createElement('div');
  container.id = 'yx-floating';
  const singleBtn = document.createElement('button');
  singleBtn.id = 'yx-single-btn';
  singleBtn.type = 'button';
  singleBtn.title = `下载当前正在播放的${platformName}视频`;
  singleBtn.textContent = '下载当前视频';
  const panelBtn = document.createElement('button');
  panelBtn.id = 'yx-panel-btn';
  panelBtn.type = 'button';
  panelBtn.title = '打开影匣侧边栏批量下载';
  panelBtn.textContent = '批量列表 (0)';
  container.append(singleBtn, panelBtn);
  if (platform === 'xiaohongshu') {
    const hint = document.createElement('div');
    hint.id = 'yx-xhs-hint';
    hint.textContent = '小红书请在侧边栏下载';
    container.prepend(hint);
  }

  function updateBadgeCount() {
    panelBtn.textContent = `批量列表 (${capturedMap.size})`;
  }

  function mountUI() {
    if (!isTopFrame || !document.body) return;
    if (!document.getElementById('yx-floating')) {
      document.body.appendChild(container);
      singleBtn.addEventListener('click', async () => {
        singleBtn.disabled = true;
        const video = await getActiveVideo();
        singleBtn.disabled = false;
        if (!video) {
          toast('暂未捕获到当前视频，请播放视频或刷新页面后重试');
          return;
        }
        await downloadWithFeedback(video, null);
      });
      panelBtn.addEventListener('click', () => {
        safeSend({ type: 'OPEN_SIDE_PANEL' });
      });
    }
    decorateVideoCards();
    const observer = new MutationObserver(scheduleDecorate);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', scheduleDecorate, { passive: true });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'GET_PAGE_VIDEOS') {
      sendResponse({ videos: Array.from(capturedMap.values()) });
      return true;
    }
    if (msg?.type === 'RESOLVE_VIDEO') {
      const detailUrl = msg.detailUrl || capturedMap.get(msg.id)?.detailUrl || null;
      resolveVideoOnDemand(null, msg.id || null, detailUrl, true)
        .then(async (video) => {
          if (!video?.url) video = await resolveViaHiddenFrame(msg.id, detailUrl);
          sendResponse({ video: video || null, error: resolveVideoOnDemand.lastError || null });
        })
        .catch(() => sendResponse({ video: null }));
      return true;
    }
    if (msg?.type === 'SCROLL_LOAD_MORE') {
      window.scrollBy({ top: window.innerHeight * 1.5, behavior: 'smooth' });
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUI);
  } else {
    mountUI();
  }
})();
