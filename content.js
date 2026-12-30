(() => {
  const host = location.hostname;
  const platform =
    host.endsWith('instagram.com') ? 'instagram'
    : host.endsWith('linkedin.com') ? 'linkedin'
    : (host.endsWith('xiaohongshu.com') || host.endsWith('rednote.com')) ? 'xiaohongshu'
    : host.includes('tiktok.com') ? 'tiktok'
    : 'douyin';
  const platformName = {
    douyin: '抖音', tiktok: 'TikTok', xiaohongshu: '小红书',
    instagram: 'Instagram', linkedin: 'LinkedIn'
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
      .replace(/\s*[-–—]\s*(抖音|TikTok|小红书|Instagram|LinkedIn).*$/i, '')
      .replace(/的(抖音|小红书)$/, '')
      .trim();
    if (cleaned) return cleaned;
    if (platform === 'instagram') {
      const reserved = new Set(['explore', 'reels', 'reel', 'p', 'tv', 'stories', 'accounts', 'direct']);
      const m = String(location.pathname || '').match(/^\/([A-Za-z0-9._]+)\/?/);
      if (m && !reserved.has(m[1].toLowerCase())) return m[1];
    }
    return `${platform}_author`;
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
    for (const raw of event.data.videos || []) {
      if (!raw?.id || (!raw?.url && !raw?.needsResolve)) continue;
      const v = platform === 'linkedin' ? enrichLinkedInVideo(raw) : raw;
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
        const risky = platform === 'instagram' || platform === 'linkedin';
        window.postMessage(
          {
            type: 'YX_RESOLVE',
            awemeId,
            resolveId,
            detailUrl,
            // Risky platforms stay passive unless the user opted in.
            allowDetail: risky ? Boolean(data?.detailResolveRisky) : true
          },
          location.origin
        );
      });
    });
  }

  function extractIdFromHref(href) {
    if (!href) return null;
    const patterns = platform === 'xiaohongshu'
      ? [/\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/i]
      : platform === 'instagram'
        ? [/\/(?:reels|reel|p|tv)\/([A-Za-z0-9_-]+)/]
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


  async function downloadWithFeedback(video, btn) {
    if (btn) btn.disabled = true;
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

  function cardRoot(el) {
    if (!el?.closest) return el;
    if (platform === 'linkedin') {
      const card = el.closest('[componentkey^="update-card-"], .feed-shared-update-v2, [data-urn*="activity"], [data-id*="urn:li:activity"], article, [role="article"]');
      if (card) return card;
      let node = el;
      for (let i = 0; i < 8 && node; i++, node = node.parentElement) {
        if (node.querySelector?.('a[href*="/feed/update/urn:li:activity:"]')) return node;
      }
      return el;
    }
    return el.closest(
      'article, [role="article"], [data-urn], [class*="feed-shared-update"], [data-e2e*="item"], [class*="ItemContainer"], [class*="item-container"], li'
    ) || el;
  }

  function hasCardButton(el) {
    if (!el) return false;
    if (el.querySelector?.('.yx-card-dl-btn')) return true;
    const root = cardRoot(el);
    return Boolean(root && root !== el && root.querySelector?.('.yx-card-dl-btn'));
  }

  function instagramArticleMeta(root) {
    const scope = root || document;
    const videoEl = scope.querySelector?.('video');
    let id = '';
    let href = '';
    for (const link of scope.querySelectorAll?.('a[href]') || []) {
      const found = extractIdFromHref(link.getAttribute('href'));
      if (found) { id = found; href = link.href; break; }
    }
    const reserved = new Set(['explore', 'reels', 'reel', 'p', 'tv', 'stories', 'accounts', 'direct']);
    let author = '';
    for (const link of scope.querySelectorAll?.('a[href]') || []) {
      const path = (link.getAttribute('href') || '').split('?')[0];
      const m = path.match(/^\/([A-Za-z0-9._]+)\/?$/);
      if (m && !reserved.has(m[1].toLowerCase())) { author = m[1]; break; }
    }
    const caption = scope.querySelector?.('h1')?.textContent?.trim() || '';
    return {
      id,
      href,
      author,
      caption,
      poster: videoEl?.poster || videoEl?.getAttribute?.('poster') || '',
      src: videoEl?.currentSrc || videoEl?.src || ''
    };
  }

  function findCapturedVideo(containerEl, awemeId = null) {
    if (awemeId && capturedMap.get(awemeId)?.url) return capturedMap.get(awemeId);
    const root = (containerEl?.closest?.('article, [role="article"]')) || cardRoot(containerEl) || containerEl;
    const ig = platform === 'instagram' ? instagramArticleMeta(root) : null;
    const link = root ? findCardLink(root) : null;
    const matchId = ig?.id || link?.id;
    if (matchId && capturedMap.get(matchId)?.url) return capturedMap.get(matchId);
    const poster = ig?.poster ||
      root?.querySelector?.('video')?.getAttribute?.('poster') ||
      root?.querySelector?.('video')?.poster || '';
    const posterKey = String(poster || '').split('?')[0];
    if (posterKey) {
      for (const video of capturedMap.values()) {
        const coverKey = String(video.cover || '').split('?')[0];
        if (video.url && coverKey && (posterKey.includes(coverKey) || coverKey.includes(posterKey))) {
          return video;
        }
      }
    }
    if (ig?.author || ig?.caption) {
      for (const video of capturedMap.values()) {
        if (!video.url) continue;
        const authorOk = !ig.author || video.author === ig.author;
        const captionOk = !ig.caption || (video.desc && ig.caption.includes(video.desc.slice(0, 40)));
        if (authorOk && captionOk && (ig.author || ig.caption)) return video;
      }
    }
    return awemeId ? capturedMap.get(awemeId) || null : null;
  }

  function parseLinkedInSources(scope) {
    const urls = [];
    const nodes = scope?.querySelectorAll?.('[data-sources], video, .video-js') || [];
    for (const node of nodes) {
      const raw = node.getAttribute?.('data-sources');
      if (raw) {
        try {
          const parsed = JSON.parse(raw.replace(/&quot;/g, '"'));
          const list = Array.isArray(parsed) ? parsed : parsed?.sources || [];
          for (const item of list) {
            const u = item?.src || item?.url;
            if (typeof u === 'string') urls.push(u);
          }
        } catch (_) {}
      }
      const src = node.currentSrc || node.src || node.getAttribute?.('src') || '';
      if (src) urls.push(src);
    }
    return urls.filter((u) => {
      try {
        const parsed = new URL(u, location.origin);
        return parsed.protocol === 'https:' &&
          parsed.hostname.endsWith('licdn.com') &&
          (parsed.pathname.includes('.mp4') || parsed.pathname.includes('mp4-'));
      } catch (_) {
        return false;
      }
    });
  }

  function linkedInPoster(scope) {
    const posterImg = scope.querySelector?.(
      'div.video-js picture.vjs-poster img, picture.vjs-poster img, .vjs-poster img'
    );
    const posterSrc = posterImg?.currentSrc || posterImg?.src || posterImg?.getAttribute?.('src') || '';
    if (posterSrc.startsWith('http')) return posterSrc;
    const videoEl = scope.querySelector?.('video');
    const poster = videoEl?.poster || videoEl?.getAttribute?.('poster') || '';
    if (poster && poster.startsWith('http')) return poster;
    const vjs = scope.querySelector?.('.vjs-poster');
    const bg = vjs?.style?.backgroundImage || '';
    const bgMatch = bg.match(/url\(["']?(https:[^"')]+)["']?\)/);
    if (bgMatch) return bgMatch[1];
    const player = scope.querySelector?.('.feed-shared-linkedin-video, .video-js, [data-sources]') || scope;
    for (const img of player.querySelectorAll?.('img') || []) {
      const src = img.currentSrc || img.src || '';
      const cls = `${img.className || ''} ${img.getAttribute?.('alt') || ''}`;
      if (!src.startsWith('http')) continue;
      if (/avatar|profile-photo|presence|ghost|company-logo|banner/i.test(cls + src)) continue;
      if (img.closest?.('.update-components-actor, .feed-shared-actor, .pv-top-card')) continue;
      return src;
    }
    return '';
  }

  function stripLinkedInMore(text) {
    return String(text || '')
      .replace(/\s*(?:…|\.\.\.)\s*(?:更多|more|see more)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function linkedInAuthorFromDom(scope) {
    for (const link of scope.querySelectorAll?.('a[href*="/company/"], a[href*="/in/"]') || []) {
      const text = (link.querySelector?.('p')?.textContent || link.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    const authorNode = scope.querySelector?.(
      '.update-components-actor__title span[aria-hidden="true"], .update-components-actor__name span[aria-hidden="true"], .feed-shared-actor__name, .update-components-actor__name, .update-components-actor__title'
    );
    return (authorNode?.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function enrichLinkedInVideo(video) {
    if (!video?.id) return video;
    const cards = document.querySelectorAll?.(
      '[componentkey^="update-card-"], .feed-shared-update-v2, [data-urn*="activity"]'
    ) || [];
    for (const card of cards) {
      const meta = linkedInMetaFromDom(card);
      if (meta.id && meta.id !== String(video.id)) continue;
      if (!meta.id && meta.cover && video.cover && meta.cover.split('?')[0] !== String(video.cover).split('?')[0]) continue;
      if (!meta.id) continue;
      return {
        ...video,
        author: meta.author || video.author,
        desc: meta.desc || video.desc,
        cover: meta.cover || video.cover,
        pageUrl: meta.detailUrl || video.pageUrl,
        detailUrl: meta.detailUrl || video.detailUrl
      };
    }
    return video;
  }

  function linkedInMetaFromDom(root) {
    const scope = cardRoot(root) || root || document;
    const author = linkedInAuthorFromDom(scope);
    const desc = stripLinkedInMore(
      scope.querySelector?.('[data-testid="expandable-text-box"], [id^="translatable-commentary-"], .update-components-text, .feed-shared-update-v2__description, .break-words')
        ?.textContent || ''
    );
    const urn = scope.getAttribute?.('data-urn') ||
      scope.getAttribute?.('data-id') ||
      scope.querySelector?.('[data-urn*="activity"], [data-id*="urn:li:activity"]')?.getAttribute?.('data-urn') ||
      scope.querySelector?.('[data-id*="urn:li:activity"]')?.getAttribute?.('data-id') ||
      '';
    const urnId = String(urn).match(/(\d{10,})/)?.[1] || '';
    const link = findCardLink(scope);
    const urls = parseLinkedInSources(scope);
    return {
      id: link?.id || urnId || '',
      author,
      desc,
      cover: linkedInPoster(scope),
      detailUrl: link?.href || '',
      src: urls[0] || '',
      urls
    };
  }

  function attachButton(containerEl, awemeId = null, detailUrl = null) {
    if (!containerEl || hasCardButton(containerEl) || containerEl.querySelector(':scope > .yx-card-dl-btn')) return;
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
        const post = cardRoot(containerEl) || containerEl.parentElement;
        const found = post ? findCardLink(post) : null;
        if (found) { effectiveId = found.id; effectiveDetail = found.href; }
      }
      let video = findCapturedVideo(containerEl, effectiveId);
      if (!video?.url) {
        video = await resolveVideoOnDemand(containerEl, effectiveId, effectiveDetail, true) || video;
      }
      if (!video?.url && platform !== 'instagram' && platform !== 'linkedin' && platform !== 'tiktok') {
        video = await resolveViaHiddenFrame(effectiveId, effectiveDetail) || video;
      }
      if (!video?.url) {
        const root = cardRoot(containerEl) || containerEl;
        const videoEl = root.querySelector?.('video') || containerEl.querySelector('video');
        const liMeta = platform === 'linkedin' ? linkedInMetaFromDom(root) : null;
        const src = (liMeta?.src) || videoEl?.currentSrc || videoEl?.src;
        if (src && src.startsWith('https://')) {
          video = {
            id: effectiveId || liMeta?.id || `dom_${Date.now()}`,
            platform,
            author: liMeta?.author || getFallbackAuthor(),
            desc: liMeta?.desc || document.title,
            cover: liMeta?.cover || videoEl?.poster || '',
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
    instagram: 'a[href*="/reel/"], a[href*="/reels/"], a[href*="/p/"]',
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
  let showFloatingButtons = false;
  function applyCardButtonSetting() {
    document.documentElement.classList.toggle('yx-hide-card-btn', !showCardButton);
  }
  function applyFloatingButtonsSetting() {
    document.documentElement.classList.toggle('yx-show-floating', showFloatingButtons);
  }
  try {
    chrome.storage.local.get(['showCardButton', 'showFloatingButtons']).then((data) => {
      showCardButton = data?.showCardButton !== false;
      showFloatingButtons = Boolean(data?.showFloatingButtons);
      applyCardButtonSetting();
      applyFloatingButtonsSetting();
      if (showCardButton) scheduleDecorate();
    }).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.showCardButton) {
        showCardButton = changes.showCardButton.newValue !== false;
        applyCardButtonSetting();
        if (showCardButton) scheduleDecorate();
      }
      if (changes.showFloatingButtons) {
        showFloatingButtons = Boolean(changes.showFloatingButtons.newValue);
        applyFloatingButtonsSetting();
      }
    });
  } catch (_) {}

  // Xiaohongshu author profile: list payloads may carry no stream and the
  // API may not even fire on first load (SSR). Build placeholders straight
  // from the visible cards so batch download always has something to work
  // with; streams are resolved on download.
  let domCollectTimer = null;
  function collectDomPlaceholders() {
    const found = [];
    if (platform === 'linkedin') {
      const roots = new Set();
      try { window.postMessage({ type: 'YX_LINKEDIN_SCAN' }, location.origin); } catch (_) {}
      document.querySelectorAll(
        '[componentkey^="update-card-"], .feed-shared-update-v2, [data-urn*="activity"], [data-id*="urn:li:activity"], article, video, [data-sources], .video-js, [data-vjs-player]'
      ).forEach((el) => roots.add(cardRoot(el) || el));
      for (const root of roots) {
        const meta = linkedInMetaFromDom(root);
        const urls = meta.urls || [];
        if (!urls.length) continue;
        let id = meta.id;
        if (!id) {
          let h = 5381;
          const key = urls[0];
          for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) >>> 0;
          id = `h${h.toString(16)}`;
        }
        const prev = capturedMap.get(id);
        const video = {
          id,
          platform,
          author: meta.author || prev?.author || 'linkedin_author',
          desc: (meta.desc || prev?.desc || '').slice(0, 200),
          cover: meta.cover || prev?.cover || '',
          createTime: prev?.createTime || null,
          duration: prev?.duration || null,
          pageUrl: meta.detailUrl || prev?.pageUrl || location.href,
          detailUrl: meta.detailUrl || prev?.detailUrl || '',
          url: urls[0],
          urls,
          needsResolve: false
        };
        if (prev && prev.url === video.url && prev.author === video.author && prev.desc === video.desc && prev.cover === video.cover) continue;
        capturedMap.set(id, video);
        found.push(video);
      }
      for (const [id, prev] of capturedMap.entries()) {
        if (prev.platform !== 'linkedin' || !prev.url) continue;
        const enriched = enrichLinkedInVideo(prev);
        if (enriched.author !== prev.author || enriched.desc !== prev.desc || enriched.cover !== prev.cover) {
          capturedMap.set(id, enriched);
          found.push(enriched);
        }
      }
    }
    const isXhsProfile = platform === 'xiaohongshu' && location.pathname.startsWith('/user/profile/');
    if (isXhsProfile) {
    const author = document.querySelector('.user-name, [class*="userName"], h1')?.textContent?.trim() ||
      'xiaohongshu_author';
    const selector = 'a[href*="/explore/"], a[href*="/discovery/item/"]';
    document.querySelectorAll(selector).forEach((link) => {
      const href = link.getAttribute('href') || '';
      const id = extractIdFromHref(href);
      if (!id || capturedMap.has(id)) return;
      const card = link.closest('section, [class*="note-item"], [class*="noteItem"]') || link;
      const looksVideo = Boolean(
        card.querySelector('video') ||
        card.querySelector('[class*="play-icon"], [class*="playIcon"], [class*="video-icon"]') ||
        /\b\d{1,2}:\d{2}\b/.test(card.textContent || '')
      );
      if (!looksVideo) return;
      const img = card.querySelector('img') || link.querySelector('img');
      const title = card.querySelector('[class*="title"], [class*="desc"]')?.textContent?.trim() ||
        link.getAttribute('aria-label') || '';
      const video = {
        id, platform, author, desc: title.slice(0, 200),
        cover: img?.src || '', createTime: null, duration: null,
        pageUrl: `${location.origin}/explore/${id}`,
        detailUrl: new URL(href, location.origin).href,
        url: '', urls: [], needsResolve: true
      };
      capturedMap.set(id, video);
      found.push(video);
    });
    }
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
      if (!awemeId && platform !== 'linkedin') continue;
      if (!looksLikeVideoCard(link)) continue;
      // Xiaohongshu profile cards: the link may be a small title link while
      // the cover lives in the card container. Attach to the card and
      // measure that instead.
      const card = platform === 'xiaohongshu'
        ? link.closest('section, [class*="note-item"], [class*="noteItem"]')
        : platform === 'tiktok' || platform === 'douyin'
          ? link.closest('[data-e2e*="item"], [data-e2e*="explore"], [class*="ItemContainer"], [class*="item-container"], [class*="DivItemContainer"], li')
          : platform === 'instagram'
            ? link.closest('article, [role="article"]') || link.parentElement
            : platform === 'linkedin'
              ? link.closest('[data-urn], [class*="feed-shared-update"], article')
              : null;
      const target = card || link;
      const rect = target.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      if (Math.max(rect.width, linkRect.width) < 90 || Math.max(rect.height, linkRect.height) < 90) continue;
      if (hasCardButton(target)) continue;
      attachButton(target, awemeId, link.href);
    }

    for (const v of document.querySelectorAll('video')) {
      const rect = v.getBoundingClientRect();
      if (rect.width < 150 || rect.height < 120) continue;
      const wrapper = v.parentElement;
      if (!wrapper || wrapper.closest('#yx-floating')) continue;
      // On feed pages (Instagram/LinkedIn) the post container holds the
      // permalink; use it so the button resolves the right video.
      const post = v.closest(
        'article, [role="article"], [data-urn], [class*="feed-shared-update"]'
      );
      if (hasCardButton(post || wrapper)) continue;
      const cardLink = post ? findCardLink(post) : null;
      attachButton(
        post || wrapper,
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
    if (msg?.type === 'GET_ACTIVE_VIDEO') {
      getActiveVideo()
        .then((video) => sendResponse({ video: video || null }))
        .catch(() => sendResponse({ video: null }));
      return true;
    }
    if (msg?.type === 'RESOLVE_VIDEO') {
      const detailUrl = msg.detailUrl || capturedMap.get(msg.id)?.detailUrl || null;
      const cached = msg.id ? capturedMap.get(msg.id) : null;
      if (cached?.url) {
        sendResponse({ video: cached, error: null });
        return true;
      }
      resolveVideoOnDemand(null, msg.id || null, detailUrl, true)
        .then(async (video) => {
          if (!video?.url && platform !== 'instagram' && platform !== 'linkedin' && platform !== 'tiktok') {
            video = await resolveViaHiddenFrame(msg.id, detailUrl);
          }
          sendResponse({ video: video || cached || null, error: resolveVideoOnDemand.lastError || null });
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
