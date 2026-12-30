(() => {
  if (window.__YX_HOOKED__) return;
  window.__YX_HOOKED__ = true;

  const host = location.hostname;
  const platform =
    host.endsWith('instagram.com') ? 'instagram'
    : host.endsWith('linkedin.com') ? 'linkedin'
    : (host.endsWith('xiaohongshu.com') || host.endsWith('rednote.com')) ? 'xiaohongshu'
    : host.includes('tiktok.com') ? 'tiktok'
    : 'douyin';
  const isTikTok = platform === 'tiktok';
  const isXhs = platform === 'xiaohongshu';
  const isNewPlatform = ['instagram', 'linkedin'].includes(platform);
  const origin = location.origin;
  let lastPath = location.pathname;
  let lastUrl = location.href;

  function post(type, extra) {
    window.postMessage({ type, platform, ...extra }, origin);
  }

  function collapseLinkedInText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function stripLinkedInMore(text) {
    return collapseLinkedInText(text)
      .replace(/\s*(?:…|\.\.\.)\s*(?:更多|more|see more)\s*$/i, '')
      .trim();
  }

  function findLinkedInCard(el) {
    if (!el) return null;
    const closest = el.closest?.(
      '[componentkey^="update-card-"], .feed-shared-update-v2, [data-urn*="activity"], [data-id*="urn:li:activity"], article'
    );
    if (closest) return closest;
    let node = el.parentElement || el.parentNode || null;
    while (node && node !== document) {
      if (node.querySelector?.('a[href*="/feed/update/urn:li:activity:"]')) return node;
      node = node.parentElement || node.parentNode || null;
    }
    return el.closest?.('div.video-js, [data-vjs-player]') || el;
  }

  function readLinkedInCardMeta(el) {
    const empty = { id: '', author: '', desc: '', cover: '' };
    if (!el) return empty;
    const player = el.closest?.('div.video-js, [data-vjs-player]') || el;
    const card = findLinkedInCard(el) || player;
    const posterImg = player.querySelector?.('picture.vjs-poster img, .vjs-poster img') ||
      card.querySelector?.('picture.vjs-poster img, .vjs-poster img');
    const innerVideo = player.querySelector?.('video') || (el.tagName === 'VIDEO' ? el : null);
    const cover =
      posterImg?.currentSrc || posterImg?.src || posterImg?.getAttribute?.('src') ||
      el.poster || el.getAttribute?.('poster') ||
      innerVideo?.poster || innerVideo?.getAttribute?.('poster') ||
      '';
    let author = '';
    for (const link of card.querySelectorAll?.('a[href*="/company/"], a[href*="/in/"]') || []) {
      const text = collapseLinkedInText(link.textContent);
      if (text) {
        author = text;
        break;
      }
    }
    if (!author) {
      const authorNode = card.querySelector?.(
        '.update-components-actor__title, .feed-shared-actor__name'
      );
      author = collapseLinkedInText(authorNode?.textContent);
    }
    const descNode = card.querySelector?.(
      '[data-testid="expandable-text-box"], [id^="translatable-commentary-"], .update-components-text, .feed-shared-update-v2__description'
    );
    const desc = stripLinkedInMore(descNode?.textContent || '');
    const activityLink = card.querySelector?.('a[href*="/feed/update/urn:li:activity:"]');
    const href = activityLink?.href || activityLink?.getAttribute?.('href') || '';
    const id = String(href).match(/urn:li:activity:(\d{10,})/)?.[1] || '';
    return { id, author, desc, cover: String(cover || '') };
  }

  function fillLinkedInCardMeta(hit, el) {
    if (!hit) return hit;
    const meta = readLinkedInCardMeta(el);
    return {
      ...hit,
      id: meta.id || hit.id,
      author: (!hit.author || hit.author === 'linkedin_author')
        ? (meta.author || hit.author || 'linkedin_author')
        : hit.author,
      desc: hit.desc || meta.desc || '',
      cover: hit.cover || meta.cover || ''
    };
  }

  function scanLinkedInPlayers() {
    if (platform !== 'linkedin' || !document.querySelectorAll) return [];
    const found = [];
    const seenPlayers = new Set();
    const players = [];
    for (const node of document.querySelectorAll('div.video-js, video.vjs-tech, video, [data-vjs-player]')) {
      const el = node.closest?.('div.video-js, [data-vjs-player]') || node;
      if (seenPlayers.has(el)) continue;
      seenPlayers.add(el);
      players.push(el);
    }
    for (const el of players) {
      const hit = resolveFromReactFiberByElement(el, null);
      if (hit?.url) found.push(fillLinkedInCardMeta(hit, el));
      try {
        const sources = el.player?.currentSources?.() || el.player?.options_?.sources || [];
        const urls = [];
        for (const s of sources) if (typeof s?.src === 'string') urls.push(s.src);
        if (urls.length && !hit) {
          const filtered = urls.filter((u) => /licdn\.com/i.test(u) && (/mp4/i.test(u)));
          if (filtered[0]) {
            const meta = readLinkedInCardMeta(el);
            found.push({
              id: meta.id || hashId(filtered[0]),
              platform,
              author: meta.author || 'linkedin_author',
              desc: meta.desc || '',
              cover: meta.cover || '',
              url: filtered[0],
              urls: filtered
            });
          }
        }
      } catch (_) {}
    }
    try {
      const entries = performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
      const resourceUrls = [];
      for (const entry of entries) {
        const u = String(entry?.name || '');
        if (!/dms\.licdn\.com/i.test(u) || !/mp4/i.test(u)) continue;
        if (!resourceUrls.includes(u)) resourceUrls.push(u);
      }
      const unmatchedPlayers = players.filter((el) => !resolveFromReactFiberByElement(el, null)?.url);
      unmatchedPlayers.forEach((el, index) => {
        const u = resourceUrls[index];
        if (!u) return;
        const meta = readLinkedInCardMeta(el);
        found.push({
          id: meta.id || hashId(u.split('?')[0]),
          platform,
          author: meta.author || 'linkedin_author',
          desc: meta.desc || '',
          cover: meta.cover || '',
          url: u,
          urls: [u]
        });
      });
    } catch (_) {}
    return found;
  }

  function scanSSRSoon() {
    setTimeout(() => emitVideos([...scanSSRData(), ...scanLinkedInPlayers()]), 500);
    setTimeout(() => emitVideos([...scanSSRData(), ...scanLinkedInPlayers()]), 1600);
  }

  function notifyRouteChange() {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      lastUrl = location.href;
      post('YX_RESET', {});
      scanSSRSoon();
    } else if (location.href !== lastUrl) {
      lastUrl = location.href;
      scanSSRSoon();
    }
  }

  const origPushState = history.pushState;
  history.pushState = function (...args) {
    const ret = origPushState.apply(this, args);
    notifyRouteChange();
    return ret;
  };
  const origReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const ret = origReplaceState.apply(this, args);
    notifyRouteChange();
    return ret;
  };
  window.addEventListener('popstate', notifyRouteChange);
  setInterval(notifyRouteChange, 800);

  function getUserPageSecUid() {
    const m = location.pathname.match(/^\/user\/([^/?#]+)/);
    return m ? m[1] : null;
  }

  function shouldCaptureRequest(reqUrl) {
    if (!reqUrl) return false;
    if (platform === 'instagram') {
      return reqUrl.includes('/api/v1/') || reqUrl.includes('graphql');
    }
    if (platform === 'linkedin') {
      return reqUrl.includes('/voyager/') || reqUrl.includes('graphql') ||
        reqUrl.includes('/sdui') || reqUrl.includes('/rsc') ||
        reqUrl.includes('linkedin.com/feed');
    }
    if (isXhs) {
      if (!reqUrl.includes('/api/sns/web/')) return false;
      return !(
        reqUrl.includes('/comment/') ||
        reqUrl.includes('/message/') ||
        reqUrl.includes('/notification/') ||
        reqUrl.includes('/login/') ||
        reqUrl.includes('/captcha')
      );
    }
    if (isTikTok) {
      if (location.pathname.startsWith('/@') && !location.pathname.includes('/video/')) {
        return (
          reqUrl.includes('/api/post/item_list/') ||
          reqUrl.includes('/api/favorite/item_list/') ||
          reqUrl.includes('/api/mix/item_list/')
        );
      }
      if (location.pathname.includes('/video/')) {
        return reqUrl.includes('/api/item/detail/');
      }
      return (
        reqUrl.includes('/api/post/item_list/') ||
        reqUrl.includes('/api/recommend/item_list/') ||
        reqUrl.includes('/api/explore/item_list/') ||
        reqUrl.includes('/api/following/item_list/') ||
        reqUrl.includes('/api/search/') ||
        reqUrl.includes('/api/item/detail/')
      );
    }
    if (!reqUrl.includes('/aweme/v1/web/') && !reqUrl.includes('/aweme/v2/web/')) return false;
    const userSecUid = getUserPageSecUid();
    if (userSecUid) {
      const isProfileApi =
        reqUrl.includes('/aweme/post/') ||
        reqUrl.includes('/aweme/favorite/') ||
        reqUrl.includes('/mix/aweme/');
      if (!isProfileApi) return false;
      if (reqUrl.includes('sec_user_id=') && !reqUrl.includes(`sec_user_id=${userSecUid}`)) return false;
      return true;
    }
    if (location.pathname.startsWith('/video/')) return reqUrl.includes('/aweme/detail/');
    if (
      reqUrl.includes('/comment/') ||
      reqUrl.includes('/user/profile/') ||
      reqUrl.includes('/notice/') ||
      reqUrl.includes('/im/')
    ) {
      return false;
    }
    return true;
  }

  function pickHttps(urls) {
    if (!Array.isArray(urls) || urls.length === 0) return '';
    return urls.find((u) => typeof u === 'string' && u.startsWith('https://')) || urls[0] || '';
  }

  function normalizeUrl(u) {
    if (!u || typeof u !== 'string') return '';
    let out = u.trim();
    if (out.startsWith('//')) out = `https:${out}`;
    if (out.startsWith('http://')) out = out.replace(/^http:\/\//, 'https://');
    return out.startsWith('https://') ? out : '';
  }

  function isPlaylistUrl(u) {
    try {
      const path = new URL(u).pathname.toLowerCase();
      return path.endsWith('.m3u8') || path.includes('.m3u8');
    } catch (_) {
      return /\.m3u8(\?|#|$)/i.test(String(u || ''));
    }
  }

  function dedupeUrls(raw) {
    const unique = [];
    const seen = new Set();
    for (const u of raw) {
      const nu = normalizeUrl(u);
      if (nu && !isPlaylistUrl(nu) && !seen.has(nu)) {
        seen.add(nu);
        unique.push(nu);
      }
    }
    return unique;
  }

  function pageUrl() {
    return `${location.origin}${location.pathname}`;
  }

  function toEpochSeconds(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }

  // ---------- Douyin / TikTok ----------
  function collectUrls(video) {
    if (!video) return [];
    const raw = [];
    const qualityOf = (item) => {
      const width = Number(item?.width || item?.Width || item?.play_addr?.width || item?.PlayAddr?.Width || 0);
      const height = Number(item?.height || item?.Height || item?.play_addr?.height || item?.PlayAddr?.Height || 0);
      const bitrate = Number(item?.bit_rate || item?.bitRate || item?.Bitrate || 0);
      return (width * height) * 1e6 + bitrate;
    };
    if (Array.isArray(video.bit_rate) && video.bit_rate.length > 0) {
      const sorted = [...video.bit_rate].sort((a, b) => qualityOf(b) - qualityOf(a));
      for (const item of sorted) {
        if (Array.isArray(item?.play_addr?.url_list)) raw.push(...item.play_addr.url_list);
      }
    }
    if (Array.isArray(video.bitRateList) && video.bitRateList.length > 0) {
      const sorted = [...video.bitRateList].sort((a, b) => qualityOf(b) - qualityOf(a));
      for (const item of sorted) {
        const list = Array.isArray(item?.playAddr)
          ? item.playAddr.map((p) => p?.src || p)
          : item?.playAddr?.urlList || [];
        raw.push(...list);
      }
    }
    if (typeof video.playApi === 'string' && video.playApi) raw.push(video.playApi);
    if (Array.isArray(video.bitrateInfo) && video.bitrateInfo.length > 0) {
      const sorted = [...video.bitrateInfo].sort((a, b) => qualityOf(b) - qualityOf(a));
      for (const item of sorted) {
        const list = item?.PlayAddr?.UrlList || item?.PlayAddr?.urlList || [];
        if (Array.isArray(list)) raw.push(...list);
      }
    }
    // Default-quality addresses last: bitrate-sorted variants above win.
    if (Array.isArray(video.play_addr?.url_list)) raw.push(...video.play_addr.url_list);
    if (Array.isArray(video.playAddr)) raw.push(...video.playAddr.map((p) => p?.src || p));
    if (typeof video.playAddr === 'string' && video.playAddr) raw.push(video.playAddr);
    else if (Array.isArray(video.playAddr?.UrlList)) raw.push(...video.playAddr.UrlList);
    else if (Array.isArray(video.playAddr?.urlList)) raw.push(...video.playAddr.urlList);
    if (typeof video.downloadAddr === 'string' && video.downloadAddr) raw.push(video.downloadAddr);
    else if (Array.isArray(video.downloadAddr?.UrlList)) raw.push(...video.downloadAddr.UrlList);

    const unique = dedupeUrls(raw);
    unique.sort((a, b) => {
      const aPlay = a.includes('/aweme/v1/play') ? 1 : 0;
      const bPlay = b.includes('/aweme/v1/play') ? 1 : 0;
      return aPlay - bPlay;
    });
    return unique;
  }

  function pickCoverUrl(video) {
    if (!video) return '';
    return normalizeUrl(
      pickHttps(video.cover?.url_list) ||
        pickHttps(video.origin_cover?.url_list) ||
        pickHttps(video.dynamic_cover?.url_list) ||
        (typeof video.cover === 'string' ? video.cover : '') ||
        (typeof video.originCover === 'string' ? video.originCover : '') ||
        (typeof video.dynamicCover === 'string' ? video.dynamicCover : '') ||
        ''
    );
  }

  function toVideoObj(item) {
    if (!item || typeof item !== 'object') return null;
    const id = item.aweme_id || item.awemeId || (item.video && item.id);
    if (!id) return null;
    const urls = collectUrls(item.video);
    if (urls.length === 0) return null;
    const durationRaw = Number(item.video?.duration ?? item.duration);
    return {
      id: String(id),
      platform,
      author:
        item.author?.nickname ||
        item.authorInfo?.nickname ||
        item.author?.uniqueId ||
        (isTikTok ? 'tiktok_author' : 'douyin_author'),
      desc: (item.desc || '').trim(),
      cover: pickCoverUrl(item.video),
      createTime: toEpochSeconds(item.create_time ?? item.createTime),
      duration: Number.isFinite(durationRaw) && durationRaw > 0
        ? Math.round(durationRaw > 10000 ? durationRaw / 1000 : durationRaw)
        : null,
      pageUrl: pageUrl(),
      url: urls[0],
      urls: urls.slice(0, 12)
    };
  }

  // ---------- Xiaohongshu ----------
  function xhsStreamUrls(video) {
    let media = video?.media;
    if (!media && typeof video?.mediaV2 === 'string') {
      try { media = JSON.parse(video.mediaV2); } catch (_) {}
    }
    if (!media && video?.mediaV2 && typeof video.mediaV2 === 'object') media = video.mediaV2;
    const originKey = video?.consumer?.originVideoKey || video?.consumer?.origin_video_key;
    const originUrls = originKey && !/\.m3u8(\?|#|$)/i.test(String(originKey))
      ? [`https://sns-video-bd.xhscdn.com/${String(originKey).replace(/^\/+/, '')}`]
      : [];
    const stream = media?.stream;
    if (!stream || typeof stream !== 'object') return originUrls;

    const variants = [];
    for (const [codecKey, arr] of Object.entries(stream)) {
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const urls = dedupeUrls([
          item.masterUrl,
          item.master_url,
          item.url,
          ...(Array.isArray(item.backupUrls) ? item.backupUrls : []),
          ...(Array.isArray(item.backup_urls) ? item.backup_urls : [])
        ]);
        if (urls.length === 0) continue;
        const codec = String(item.videoCodec || item.codec || codecKey || '').toLowerCase();
        const codecScore = /h264|avc/.test(codec) ? 3 : /h265|hevc/.test(codec) ? 2 : /av1/.test(codec) ? 1 : 0;
        const hasAudio = Number(item.audioChannels || item.audio_channels || 0) > 0 ||
          Number(item.audioBitrate || item.audio_bitrate || 0) > 0;
        const area = (Number(item.width) || 0) * (Number(item.height) || 0);
        const bitrate = Number(item.videoBitrate || item.video_bitrate || item.avgBitrate || 0);
        const format = String(item.format || '').toLowerCase();
        if (format.includes('m3u8') || format.includes('hls')) continue;
        const isMp4 = format.includes('mp4') || urls[0].includes('.mp4');
        const score =
          (hasAudio ? 1e12 : 0) +
          (isMp4 ? 1e11 : 0) +
          codecScore * 1e10 +
          Math.min(area, 4e7) * 100 +
          Math.min(bitrate, 2e7);
        variants.push({ urls, score });
      }
    }
    variants.sort((a, b) => b.score - a.score);
    return dedupeUrls([...originUrls, ...variants.flatMap((v) => v.urls)]).slice(0, 12);
  }

  function xhsCover(note) {
    const candidates = [
      note.cover?.urlDefault,
      note.cover?.url_default,
      note.cover?.url,
      note.imageList?.[0]?.urlDefault,
      note.imageList?.[0]?.url_default,
      note.imageList?.[0]?.url,
      note.image_list?.[0]?.url_default,
      note.image_list?.[0]?.url
    ];
    for (const c of candidates) {
      const u = normalizeUrl(c);
      if (u) return u;
    }
    return '';
  }

  function toXhsVideoObj(rawItem) {
    if (!rawItem || typeof rawItem !== 'object') return null;
    const note = rawItem.noteCard || rawItem.note_card || rawItem.note || rawItem;
    if (!note || typeof note !== 'object') return null;
    const noteType = String(note.type || rawItem.type || note.noteType || rawItem.noteType || '').toLowerCase();
    if (noteType === 'normal' || noteType === 'image' || noteType === 'images') return null;
    const video = note.video;
    const hasVideoMedia = Boolean(
      video && typeof video === 'object' && (
        video.media || video.mediaV2 ||
        video.consumer?.originVideoKey || video.consumer?.origin_video_key ||
        video.media?.stream
      )
    );
    const isVideoNote = noteType === 'video' || hasVideoMedia;
    if (!isVideoNote) return null;
    const id = note.noteId || note.note_id || note.id || rawItem.id;
    if (!id || !/^[0-9a-f]{16,32}$/i.test(String(id))) return null;
    const urls = xhsStreamUrls(note.video);
    // Profile/feed list payloads often carry only cover+title, no stream.
    // Keep a placeholder so the side panel can list it and resolve the
    // stream on download (detail page, anti-risk paced).
    const needsResolve = urls.length === 0;
    const xsecToken = rawItem.xsecToken || rawItem.xsec_token || note.xsecToken || note.xsec_token || '';
    const detailUrl = `${origin}/explore/${id}` +
      (xsecToken ? `?xsec_token=${encodeURIComponent(xsecToken)}&xsec_source=pc_user` : '');
    const title = (note.displayTitle || note.display_title || note.title || '').trim();
    const desc = (note.desc || '').trim();
    const durationRaw = Number(
      note.video?.capa?.duration ?? note.video?.media?.duration ?? note.video?.duration
    );
    return {
      id: String(id),
      platform,
      author:
        note.user?.nickname ||
        note.user?.nick_name ||
        note.user?.name ||
        'xiaohongshu_author',
      desc: title && desc && title !== desc ? `${title} ${desc}` : title || desc,
      cover: xhsCover(note),
      createTime: toEpochSeconds(note.time ?? note.timestamp ?? note.createTime),
      duration: Number.isFinite(durationRaw) && durationRaw > 0
        ? Math.round(durationRaw > 10000 ? durationRaw / 1000 : durationRaw)
        : null,
      pageUrl: `${origin}/explore/${id}`,
      url: urls[0] || '',
      urls,
      needsResolve,
      detailUrl
    };
  }


  // ---------- Instagram / LinkedIn ----------
  // Best-effort generic scanning of data the page already loaded for the
  // signed-in user. No login/paywall/DRM bypass; DASH-only streams
  // (split audio/video manifests) are skipped, only progressive MP4s.
  function hashId(text) {
    let h = 5381;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return `h${h.toString(16)}`;
  }

  function textOf(v) {
    if (typeof v === 'string') return v.trim();
    if (!v || typeof v !== 'object') return '';
    if (typeof v.text === 'string') return v.text.trim();
    if (v.text && typeof v.text === 'object') return textOf(v.text);
    if (typeof v.accessibilityText === 'string') return v.accessibilityText.trim();
    return '';
  }

  function padBase64(value) {
    const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    const pad = normalized.length % 4;
    return pad ? normalized + '='.repeat(4 - pad) : normalized;
  }

  function decodeEfg(url) {
    try {
      const efg = new URL(url).searchParams.get('efg');
      if (!efg) return '';
      const padded = padBase64(efg);
      const raw = typeof atob === 'function' ? atob(padded) : '';
      return String(raw || '').toLowerCase();
    } catch (_) {
      return '';
    }
  }

  function isInstagramSegmentUrl(url) {
    return /[?&](bytestart|byteend)=/i.test(String(url || ''));
  }

  function instagramStreamKind(url, version = null) {
    if (!url || isInstagramSegmentUrl(url)) return 'segment';
    if (version?.has_audio === false || version?.hasAudio === false) return 'video-only';
    const efg = decodeEfg(url);
    if (/dash|video_only/.test(efg) && !/progressive|xpv_progressive/.test(efg)) return 'video-only';
    if (/\/dash\//i.test(url)) return 'video-only';
    if (/progressive|xpv_progressive/.test(efg)) return 'muxed';
    const type = Number(version?.type);
    if ([101, 102, 103].includes(type)) return 'muxed';
    if (!efg) return 'muxed';
    return 'unknown';
  }

  function isInstagramVideoOnly(version) {
    const kind = instagramStreamKind(version?.url, version);
    return kind === 'video-only' || kind === 'segment';
  }

  function instagramProfileUsername() {
    const reserved = new Set(['explore', 'reels', 'reel', 'p', 'tv', 'stories', 'accounts', 'direct', 'about', 'legal']);
    const m = String(location.pathname || '').match(/^\/([A-Za-z0-9._]+)\/?/);
    return m && !reserved.has(m[1].toLowerCase()) ? m[1] : '';
  }

  function instagramAuthor(obj, media) {
    return (
      media?.user?.username ||
      media?.owner?.username ||
      obj?.user?.username ||
      obj?.owner?.username ||
      media?.caption?.user?.username ||
      instagramProfileUsername() ||
      ''
    );
  }

  function instagramCaption(media) {
    return (
      textOf(media?.caption) ||
      textOf(media?.edge_media_to_caption?.edges?.[0]?.node) ||
      ''
    );
  }

  function toInstagramVideoObj(obj) {
    const media = obj.shortcode_media && typeof obj.shortcode_media === 'object'
      ? obj.shortcode_media
      : (obj.media && (Array.isArray(obj.media.video_versions) || typeof obj.media.video_url === 'string')
        ? obj.media
        : obj);
    const versions = Array.isArray(media.video_versions)
      ? media.video_versions.filter((v) => typeof v?.url === 'string' && !isInstagramSegmentUrl(v.url))
      : [];
    const byArea = (a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
    const muxed = versions.filter((v) => instagramStreamKind(v.url, v) === 'muxed').sort(byArea);
    const unknown = versions.filter((v) => instagramStreamKind(v.url, v) === 'unknown').sort(byArea);
    const progressiveVideoUrl = typeof media.video_url === 'string' &&
      !isInstagramSegmentUrl(media.video_url) &&
      instagramStreamKind(media.video_url) !== 'video-only'
      ? media.video_url
      : '';
    // Progressive muxed audio+video always outranks DASH/video-only, even
    // when the DASH track has a higher resolution.
    const urls = dedupeUrls([
      ...muxed.map((v) => v.url),
      progressiveVideoUrl,
      ...unknown.map((v) => v.url)
    ]);
    if (urls.length === 0) return null;
    const code = media.code || media.shortcode || obj.code || obj.shortcode || '';
    const id = code || media.pk || media.id || obj.pk || obj.id;
    if (!id) return null;
    const cover =
      media.image_versions2?.candidates?.[0]?.url ||
      media.display_url || media.thumbnail_src ||
      obj.display_url || '';
    const duration = Number(media.video_duration ?? obj.video_duration);
    const author = instagramAuthor(obj, media);
    return {
      id: String(id),
      platform,
      author: author || 'instagram_author',
      desc: instagramCaption(media),
      cover: normalizeUrl(cover),
      createTime: toEpochSeconds(media.taken_at ?? media.taken_at_timestamp ?? obj.taken_at),
      duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
      pageUrl: code ? `https://www.instagram.com/reel/${code}/` : pageUrl(),
      url: urls[0],
      urls: urls.slice(0, 12)
    };
  }

  function linkedinStreamUrls(obj) {
    const streams =
      obj.progressiveStreams ||
      obj.videoPlayMetadata?.progressiveStreams ||
      obj.media?.progressiveStreams ||
      obj.video?.progressiveStreams;
    const found = [];
    if (Array.isArray(streams)) {
      const sorted = [...streams].sort(
        (a, b) => (b.bitRate || b.bitrate || 0) - (a.bitRate || a.bitrate || 0)
      );
      for (const s of sorted) {
        const locs = s?.streamingLocations || s?.locations || [];
        for (const loc of locs) if (typeof loc?.url === 'string') found.push(loc.url);
        if (typeof s?.url === 'string') found.push(s.url);
      }
    }
    if (Array.isArray(obj.streamingLocations)) {
      for (const loc of obj.streamingLocations) {
        if (typeof loc?.url === 'string') found.push(loc.url);
      }
    }
    // Current player: React props playerParams.playlist[].sources[]
    const playlists = [
      ...(Array.isArray(obj.playerParams?.playlist) ? obj.playerParams.playlist : []),
      ...(Array.isArray(obj.playlist) ? obj.playlist : [])
    ];
    const sources = [];
    for (const item of playlists) {
      if (Array.isArray(item?.sources)) sources.push(...item.sources);
    }
    if (Array.isArray(obj.sources)) sources.push(...obj.sources);
    const heightOf = (s) => {
      const m = String(s?.src || s?.url || '').match(/mp4-(\d+)p/);
      return Number(s?.height || s?.bitrate || s?.bitRate || (m ? m[1] : 0)) || 0;
    };
    sources.sort((a, b) => heightOf(b) - heightOf(a));
    for (const s of sources) {
      const u = s?.src || s?.url;
      if (typeof u === 'string') found.push(u);
    }
    return dedupeUrls(found).filter((u) => {
      try {
        const parsed = new URL(u);
        return parsed.hostname.endsWith('licdn.com') &&
          (parsed.pathname.includes('.mp4') || parsed.pathname.includes('mp4-'));
      } catch (_) { return false; }
    });
  }

  function toLinkedInVideoObj(obj) {
    const urls = linkedinStreamUrls(obj);
    if (urls.length === 0) return null;
    const urn = String(obj.entityUrn || obj.urn || obj.activityUrn || obj.updateUrn || '');
    const urnId = urn.match(/(\d{10,})/)?.[1];
    let id = urnId || obj.id;
    if (!id || !/^[A-Za-z0-9_-]+$/.test(String(id))) {
      try { id = hashId(new URL(urls[0]).pathname); } catch (_) { return null; }
    }
    const durationMs = Number(obj.duration ?? obj.videoPlayMetadata?.duration);
    const thumb =
      obj.thumbnail?.url ||
      obj.videoPlayMetadata?.thumbnail?.url ||
      obj.videoPlayMetadata?.thumbnail?.artifacts?.[0]?.fileIdentifyingUrlPathSegment ||
      obj.poster || obj.image?.url ||
      obj.thumbnails?.[0]?.url ||
      obj.playerParams?.thumbnail ||
      '';
    const thumbUrl = typeof thumb === 'string' && thumb.startsWith('http')
      ? thumb
      : (obj.videoPlayMetadata?.thumbnail?.rootUrl && typeof thumb === 'string'
        ? `${obj.videoPlayMetadata.thumbnail.rootUrl}${thumb}`
        : '');
    return {
      id: String(id),
      platform,
      author:
        textOf(obj.actor?.name) || textOf(obj.author?.name) ||
        textOf(obj.owner?.name) || textOf(obj.actor?.name?.text) ||
        textOf(obj.name) || 'linkedin_author',
      desc:
        textOf(obj.commentary) || textOf(obj.commentary?.text) ||
        textOf(obj.description) || textOf(obj.title) || textOf(obj.text),
      cover: normalizeUrl(thumbUrl),
      createTime: toEpochSeconds(obj.createdAt ?? obj.publishedAt ?? obj.created_time),
      duration: Number.isFinite(durationMs) && durationMs > 0
        ? Math.round(durationMs > 10000 ? durationMs / 1000 : durationMs)
        : null,
      pageUrl: urnId
        ? `https://www.linkedin.com/feed/update/urn:li:activity:${urnId}/`
        : pageUrl(),
      url: urls[0],
      urls: urls.slice(0, 12)
    };
  }

  function toNewPlatformVideoObj(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (platform === 'instagram') return toInstagramVideoObj(obj);
    if (platform === 'linkedin') return toLinkedInVideoObj(obj);
    return null;
  }

  function extractFromPayload(data) {
    if (!data || typeof data !== 'object') return [];
    if (isXhs || isNewPlatform) return scanObject(data, null);
    const results = [];
    const list = [];
    if (Array.isArray(data.aweme_list)) list.push(...data.aweme_list);
    if (data.aweme_detail) list.push(data.aweme_detail);
    if (Array.isArray(data.itemList)) list.push(...data.itemList);
    if (data.itemInfo?.itemStruct) list.push(data.itemInfo.itemStruct);
    if (Array.isArray(data.data)) {
      for (const entry of data.data) {
        if (entry?.aweme_info) list.push(entry.aweme_info);
        else if (entry?.item) list.push(entry.item);
        else if ((entry?.aweme_id || entry?.awemeId || entry?.id) && entry?.video) list.push(entry);
      }
    }
    for (const item of list) {
      const v = toVideoObj(item);
      if (v) results.push(v);
    }
    return results;
  }

  function emitVideos(videos) {
    if (!videos || videos.length === 0) return;
    const byId = new Map();
    for (const v of videos) if (v?.id && (v?.url || v?.needsResolve)) {
      const prev = byId.get(v.id);
      if (!prev) {
        byId.set(v.id, v);
        continue;
      }
      const prevScore = (prev.url ? 4 : 0) + (prev.author && !/_(author)$/.test(prev.author) ? 2 : 0) + (prev.desc ? 1 : 0) + (prev.cover ? 1 : 0);
      const nextScore = (v.url ? 4 : 0) + (v.author && !/_(author)$/.test(v.author) ? 2 : 0) + (v.desc ? 1 : 0) + (v.cover ? 1 : 0);
      if (nextScore > prevScore || (prev.needsResolve && v.url)) byId.set(v.id, { ...prev, ...v, cover: v.cover || prev.cover, desc: v.desc || prev.desc, author: (!v.author || /_(author)$/.test(v.author)) ? prev.author : v.author });
    }
    if (byId.size) post('YX_VIDEOS', { videos: Array.from(byId.values()).slice(0, 300) });
  }

  function scanObject(root, targetId, maxDepth = 9, budgetLimit = 8000) {
    const found = [];
    const seenIds = new Set();
    const visited = new Set();
    let budget = budgetLimit;

    function consider(obj) {
      const v = isXhs ? toXhsVideoObj(obj) : isNewPlatform ? toNewPlatformVideoObj(obj) : toVideoObj(obj);
      if (v && !seenIds.has(v.id) && (!targetId || v.id === String(targetId))) {
        seenIds.add(v.id);
        found.push(v);
      }
    }

    function walk(obj, depth) {
      if (!obj || typeof obj !== 'object' || depth > maxDepth || visited.has(obj) || budget-- <= 0) return;
      visited.add(obj);
      if (obj.video) consider(obj);
      if (obj.noteCard || obj.note_card) consider(obj);
      if (isXhs && obj.type === 'video' && (obj.noteId || obj.note_id || obj.id)) consider(obj);
      if (isNewPlatform && (
        obj.video_versions || obj.video_url || obj.shortcode_media ||
        obj.progressiveStreams || obj.streamingLocations || obj.playerParams ||
        obj.videoPlayMetadata || obj.media?.video_versions || obj.media?.video_url
      )) consider(obj);
      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length && i < 300; i++) walk(obj[i], depth + 1);
      } else {
        const keys = Object.keys(obj);
        for (let i = 0; i < keys.length && i < 120; i++) {
          const k = keys[i];
          if (k === 'return' || k === 'child' || k === 'sibling' || k === '_owner') continue;
          walk(obj[k], depth + 1);
        }
      }
    }
    walk(root, 0);
    return found;
  }

  function scanSSRData(targetId = null) {
    const found = [];
    if (isNewPlatform) {
      try {
        if (window.__INITIAL_STATE__) found.push(...scanObject(window.__INITIAL_STATE__, targetId, 10));
      } catch (_) {}
      try {
        const scripts = document.querySelectorAll
          ? document.querySelectorAll('script[type="application/json"]')
          : [];
        let count = 0;
        for (const el of scripts) {
          if (count++ > 40) break;
          const text = el?.textContent || '';
          if (!text || text.length > 4 * 1024 * 1024) continue;
          try { found.push(...scanObject(JSON.parse(text), targetId, 10)); } catch (_) {}
        }
      } catch (_) {}
      if (platform === 'linkedin') {
        try {
          const codes = document.querySelectorAll ? document.querySelectorAll('code') : [];
          let count = 0;
          for (const el of codes) {
            if (count++ > 80) break;
            const text = (el?.textContent || '').trim();
            if (!text.startsWith('{') || text.length > 4 * 1024 * 1024) continue;
            try { found.push(...scanObject(JSON.parse(text), targetId, 12, 20000)); } catch (_) {}
          }
        } catch (_) {}
      }
      return found;
    }
    if (isXhs) {
      try {
        if (window.__INITIAL_STATE__) found.push(...scanObject(window.__INITIAL_STATE__, targetId, 12, 60000));
      } catch (_) {}
      return found;
    }
    if (isTikTok) {
      for (const id of ['__UNIVERSAL_DATA_FOR_REHYDRATION__', 'SIGI_STATE']) {
        try {
          const el = document.getElementById(id);
          if (el?.textContent) found.push(...scanObject(JSON.parse(el.textContent), targetId, 9));
        } catch (_) {}
      }
      return found;
    }
    try {
      const renderEl = document.getElementById('RENDER_DATA');
      if (renderEl?.textContent) {
        found.push(...scanObject(JSON.parse(decodeURIComponent(renderEl.textContent)), targetId, 9));
      }
    } catch (_) {}
    try {
      if (window._ROUTER_DATA) found.push(...scanObject(window._ROUTER_DATA, targetId, 9));
    } catch (_) {}
    try {
      if (Array.isArray(self.__pace_f)) {
        for (const chunk of self.__pace_f) {
          if (Array.isArray(chunk) && typeof chunk[1] === 'string' && chunk[1].includes('aweme')) {
            const start = chunk[1].indexOf('{');
            if (start >= 0) {
              try { found.push(...scanObject(JSON.parse(chunk[1].slice(start)), targetId, 9)); } catch (_) {}
            }
          }
        }
      }
    } catch (_) {}
    return found;
  }

  function resolveFromReactFiberByElement(el, targetId = null) {
    if (!el) return null;
    // Walk up ancestors: the <video> wrapper itself often carries no
    // props; the feed item container a few levels up does.
    let node = el;
    for (let level = 0; level < 8 && node; level++, node = node.parentElement) {
      const fiberKey = Object.keys(node).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      if (!fiberKey) continue;
      let fiber = node[fiberKey];
      for (let i = 0; i < 24 && fiber; i++) {
        const props = fiber.memoizedProps;
        if (props && typeof props === 'object') {
          const hits = scanObject(props, targetId, 7, 20000);
          if (hits.length > 0) return hits[0];
        }
        fiber = fiber.return;
      }
    }
    return null;
  }

  // Find a video id near an element: data attributes or links in ancestors.
  function findIdNearElement(el) {
    let node = el;
    for (let level = 0; level < 8 && node; level++, node = node.parentElement) {
      const attrs = node.attributes ? Array.from(node.attributes) : [];
      for (const attr of attrs) {
        const v = attr.value || '';
        const m = v.match(/(?:modal_id=|\/video\/|\/explore\/|\/reel\/)([0-9a-f]{6,32})/i);
        if (m) return m[1];
        if (/^(data-(aweme|video|note|item)-?id)$/i.test(attr.name) && /^[0-9a-f]{6,32}$/i.test(v)) return v;
      }
      const link = node.querySelector?.('a[href*="modal_id="], a[href*="/video/"], a[href*="/explore/"], a[href*="/reel/"]');
      if (link) {
        const m = (link.getAttribute('href') || '').match(/(?:modal_id=|\/video\/|\/explore\/|\/reel\/)([0-9a-f]{6,32})/i);
        if (m) return m[1];
      }
    }
    return null;
  }

  function resolveFromReactFiber(targetId) {
    const selectors = isXhs
      ? [`a[href*="/explore/${targetId}"]`, `a[href*="/discovery/item/${targetId}"]`]
      : platform === 'instagram' ? [`a[href*="/reel/${targetId}"]`, `a[href*="/p/${targetId}"]`]
      : platform === 'linkedin' ? [`a[href*="${targetId}"]`]
      : [`a[href*="/video/${targetId}"]`, `a[href*="modal_id=${targetId}"]`];
    for (const sel of selectors) {
      const hit = resolveFromReactFiberByElement(document.querySelector(sel), targetId);
      if (hit) return hit;
    }
    return null;
  }


  // ---------- Detail-page auto-resolve ----------
  // List/feed pages often carry only cover+title; the stream URL appears
  // only on the detail page. When a card download has no URL yet, fetch
  // the detail page HTML with the user's own session and parse its SSR
  // state, so the user does not have to open/play the video first.
  const detailCache = new Map();
  let detailQueue = Promise.resolve();
  let lastDetailFetchAt = 0;
  // Anti-risk pacing: detail fetches look like a person opening videos,
  // not a crawler. Burst fetches get random 1.5-4s gaps, at most 30
  // fetches per rolling 10 minutes, and any risk signal (403/429/captcha)
  // stops all detail fetching for a cooldown instead of retrying.
  // Instagram/LinkedIn accounts are high-value and their
  // risk systems are stricter: much slower pacing, lower caps, longer
  // cooldowns, and detail auto-resolve is opt-in (off by default).
  const isRiskyPlatform = ['instagram', 'linkedin'].includes(platform);
  // Per-platform detail-fetch pacing. Xiaohongshu is relaxed at the user's
  // request (2026-12-29: account risk there is acceptable); Douyin/TikTok
  // stay cautious; Instagram/LinkedIn stay strictest and opt-in.
  const DETAIL_PACING = isRiskyPlatform
    ? { cap: 10, gapMin: 4000, gapSpan: 6000, riskCooldownMin: 120, failCooldownMin: 30 }
    : isXhs
      ? { cap: 100, gapMin: 500, gapSpan: 1000, riskCooldownMin: 10, failCooldownMin: 3 }
      : { cap: 30, gapMin: 1500, gapSpan: 2500, riskCooldownMin: 30, failCooldownMin: 10 };
  const DETAIL_BURST_CAP = DETAIL_PACING.cap;
  const DETAIL_WINDOW_MS = 10 * 60 * 1000;
  let detailFetchTimes = [];
  let detailCooldownUntil = 0;
  let detailConsecutiveFailures = 0;
  let detailLastError = null;
  let detailDebug = '';

  function parseJsonLoose(text) {
    if (!text) return null;
    const cleaned = text
      .replace(/&quot;/g, '"')
      .replace(/&#34;/g, '"')
      .replace(/:undefined(?=[,}])/g, ':null')
      .replace(/:-?Infinity(?=[,}])/g, ':null')
      .replace(/:NaN(?=[,}])/g, ':null')
      .replace(/\[undefined\]/g, '[null]');
    try { return JSON.parse(cleaned); } catch (_) { return null; }
  }

  function extractScriptJson(html, id) {
    const re = new RegExp(`<script[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</script>`);
    const m = html.match(re);
    if (!m) return null;
    let text = m[1].trim();
    if (id === 'RENDER_DATA') {
      try { text = decodeURIComponent(text); } catch (_) {}
    }
    return parseJsonLoose(text);
  }

  function extractInitialState(html) {
    const marker = html.indexOf('__INITIAL_STATE__');
    if (marker < 0) return null;
    const segment = html.slice(marker, marker + 8 * 1024 * 1024);
    const parseAt = segment.indexOf('JSON.parse(');
    if (parseAt >= 0 && parseAt < 80) {
      const quoted = segment.slice(parseAt + 'JSON.parse('.length).trim();
      try {
        const inner = JSON.parse(quoted.replace(/\);?[\s\S]*$/, ''));
        if (typeof inner === 'string') return parseJsonLoose(inner);
      } catch (_) {}
    }
    // Brace-walk the object literal: regex/slice to </script> breaks when
    // strings inside the state contain markup or the assignment is long.
    const start = segment.indexOf('{');
    if (start < 0) return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < segment.length; i++) {
      const ch = segment[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return parseJsonLoose(segment.slice(start, i + 1));
      }
    }
    return null;
  }

  // Direct path lookup for Xiaohongshu detail state: the full state is
  // huge and a generic scan can exhaust its budget before reaching the
  // target note, so go straight to noteDetailMap[targetId].
  function xhsDirectFromState(data, targetId) {
    if (!data || !targetId) return null;
    const maps = [
      data.note?.noteDetailMap,
      data.noteDetailMap,
      data.note?.note_detail_map,
      data.initialState?.note?.noteDetailMap
    ];
    for (const map of maps) {
      const entry = map?.[targetId];
      if (!entry) continue;
      const v = toXhsVideoObj(entry.note || entry);
      if (v) return v;
      const hits = scanObject(entry, targetId, 8, 20000);
      if (hits.length > 0) return hits[0];
    }
    return null;
  }

  function parseDetailHtml(html, targetId) {
    if (!html || typeof html !== 'string') return null;
    const candidates = [];
    for (const id of ['RENDER_DATA', '__UNIVERSAL_DATA_FOR_REHYDRATION__', 'SIGI_STATE']) {
      const data = extractScriptJson(html, id);
      if (data) candidates.push(data);
    }
    const initial = extractInitialState(html);
    if (initial) candidates.push(initial);
    if (isNewPlatform) {
      const scriptRe = /<script[^>]*>([\s\S]*?)<\/script>/g;
      let m;
      let count = 0;
      while ((m = scriptRe.exec(html)) && count++ < 80) {
        const text = m[1].trim();
        if (!text.startsWith('{') || text.length > 4 * 1024 * 1024) continue;
        const data = parseJsonLoose(text);
        if (data) candidates.push(data);
      }
    }
    if (isXhs) {
      for (const data of candidates) {
        const direct = xhsDirectFromState(data, targetId);
        if (direct) return direct;
      }
    }
    for (const data of candidates) {
      const hits = scanObject(data, targetId, 12, 60000);
      if (hits.length > 0) return hits[0];
    }
    if (isNewPlatform && targetId) {
      // Last resort on a detail page the user explicitly clicked: the
      // first progressive MP4 on the platform CDN in the SSR HTML.
      const cdn = {
        instagram: 'cdninstagram\\.com',
        linkedin: 'licdn\\.com'
      }[platform];
      const unescaped = html.replace(/\\\//g, '/').replace(/\\u0026/g, '&');
      const re = new RegExp(`https://[^"'\\s<>]*${cdn}[^"'\\s<>]*\\.mp4[^"'\\s<>]*`, 'i');
      const hit = unescaped.match(re);
      if (hit) {
        const url = normalizeUrl(hit[0]);
        if (url) {
          return {
            id: String(targetId), platform, author: `${platform}_author`,
            desc: '', cover: '', createTime: null, duration: null,
            pageUrl: pageUrl(), url, urls: [url]
          };
        }
      }
    }
    return null;
  }

  function detailUrlFor(awemeId, detailUrl) {
    if (detailUrl) {
      try {
        const u = new URL(detailUrl, origin);
        if (u.origin === origin) return u.href;
      } catch (_) {}
    }
    if (!awemeId) return null;
    if (isXhs) return `${origin}/explore/${awemeId}`;
    if (platform === 'instagram') return `${origin}/reel/${awemeId}/`;
    if (platform === 'linkedin') {
      return /^\d{10,}$/.test(String(awemeId))
        ? `${origin}/feed/update/urn:li:activity:${awemeId}/`
        : null;
    }
    return `${origin}/video/${awemeId}`;
  }

  function resolveFromDetailPage(awemeId, detailUrl) {
    const url = detailUrlFor(awemeId, detailUrl);
    if (!url || !awemeId) return Promise.resolve(null);
    if (detailCache.has(awemeId)) return detailCache.get(awemeId);
    const task = detailQueue.then(async () => {
      detailLastError = null;
      const now = Date.now();
      if (now < detailCooldownUntil) {
        detailLastError = 'cooldown';
        return null;
      }
      detailFetchTimes = detailFetchTimes.filter((ts) => now - ts < DETAIL_WINDOW_MS);
      if (detailFetchTimes.length >= DETAIL_BURST_CAP) {
        detailLastError = 'cap';
        return null;
      }
      // First fetch after a quiet period is immediate (single card click);
      // rapid follow-ups wait a human-like random gap.
      const sinceLast = now - lastDetailFetchAt;
      if (lastDetailFetchAt && sinceLast < 10000) {
        const gap = DETAIL_PACING.gapMin + Math.random() * DETAIL_PACING.gapSpan;
        const wait = Math.max(0, gap - sinceLast);
        if (wait) await new Promise((r) => setTimeout(r, wait));
      }
      lastDetailFetchAt = Date.now();
      detailFetchTimes.push(lastDetailFetchAt);
      try {
        const res = await origFetch(url, {
          credentials: 'include',
          headers: { accept: 'text/html', 'accept-language': 'zh-CN,zh;q=0.9' }
        });
        if (res.status === 403 || res.status === 429) {
          detailCooldownUntil = Date.now() + DETAIL_PACING.riskCooldownMin * 60 * 1000;
          detailLastError = 'risk';
          return null;
        }
        detailDebug = `status=${res.status}`;
        if (!res.ok) {
          detailConsecutiveFailures++;
          if (detailConsecutiveFailures >= 3) {
            detailCooldownUntil = Date.now() + DETAIL_PACING.failCooldownMin * 60 * 1000;
            detailLastError = 'cooldown';
          }
          return null;
        }
        const html = await res.text();
        detailDebug += ` len=${html ? html.length : 0}` +
          ` render=${html.includes('RENDER_DATA')}` +
          ` initial=${html.includes('__INITIAL_STATE__')}` +
          ` noteMap=${html.includes('noteDetailMap')}` +
          ` aweme=${html.includes('aweme_detail') || html.includes('aweme_id')}` +
          ` final=${(res.url || '').slice(0, 60)}`;
        if (!html || html.length > 6 * 1024 * 1024) return null;
        if (/captcha|verifycenter|安全验证|人机验证/.test(html.slice(0, 200000))) {
          detailCooldownUntil = Date.now() + DETAIL_PACING.riskCooldownMin * 60 * 1000;
          detailLastError = 'risk';
          return null;
        }
        const video = parseDetailHtml(html, awemeId);
        if (video) {
          detailConsecutiveFailures = 0;
          try {
            const u = new URL(url);
            video.pageUrl = `${u.origin}${u.pathname}`;
          } catch (_) {}
          emitVideos([video]);
        } else {
          detailConsecutiveFailures++;
          if (detailConsecutiveFailures >= 3) {
            detailCooldownUntil = Date.now() + DETAIL_PACING.failCooldownMin * 60 * 1000;
            detailLastError = 'cooldown';
          }
        }
        return video;
      } catch (_) {
        detailConsecutiveFailures++;
        return null;
      }
    });
    detailQueue = task.catch(() => {});
    detailCache.set(awemeId, task);
    task.then((v) => { if (!v) detailCache.delete(awemeId); });
    return task;
  }


  // Instagram shortcode -> media pk (base64 over its alphabet), then the
  // media info endpoint returns video_versions directly. One request on
  // explicit user click, riding the page's logged-in session.

  async function resolveInstagramByCode(code) {
    if (!code || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let pk = 0n;
    for (const ch of code) {
      const idx = alphabet.indexOf(ch);
      if (idx < 0) return null;
      pk = pk * 64n + BigInt(idx);
    }
    try {
      const res = await origFetch(`${origin}/api/v1/media/${pk.toString()}/info/`, {
        credentials: 'include',
        headers: { 'x-ig-app-id': '936619743392459', accept: 'application/json' }
      });
      if (!res.ok) return null;
      const data = await res.json();
      const item = data?.items?.[0];
      if (!item) return null;
      const video = toInstagramVideoObj(item);
      if (video) emitVideos([video]);
      return video;
    } catch (_) {
      return null;
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== origin || event.data?.type !== 'YX_LINKEDIN_SCAN') return;
    emitVideos([...scanSSRData(), ...scanLinkedInPlayers()]);
  });

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== origin || event.data?.type !== 'YX_RESOLVE') return;
    const { awemeId, resolveId, detailUrl, allowDetail } = event.data;
    let video = null;
    if (resolveId) {
      const el = document.querySelector(`[data-yx-resolve-id="${resolveId}"]`);
      video = resolveFromReactFiberByElement(el, awemeId || null);
    }
    if (!video && awemeId) video = resolveFromReactFiber(awemeId);
    if (!video) {
      const hits = scanSSRData(awemeId || null);
      if (hits.length > 0) {
        video = awemeId
          ? hits[0]
          : hits.find((v) => location.pathname.includes(v.id)) || (hits.length === 1 ? hits[0] : null);
      }
    }
    let effectiveId = awemeId;
    if (!video && !effectiveId && resolveId) {
      const el = document.querySelector(`[data-yx-resolve-id="${resolveId}"]`);
      effectiveId = findIdNearElement(el);
      if (effectiveId) {
        const hits = scanSSRData(effectiveId);
        if (hits.length > 0) video = hits[0];
      }
    }
    if (!video && effectiveId && platform === 'instagram') {
      video = await resolveInstagramByCode(effectiveId);
    }
    if (!video && effectiveId) {
      // LinkedIn / Instagram stay passive-first: only hit detail pages when
      // the user opted in. Extra automatic fetches are what trip 403/429.
      if (isRiskyPlatform && !allowDetail) detailLastError = 'disabled';
      else if (platform === 'linkedin' && !allowDetail) detailLastError = 'disabled';
      else video = await resolveFromDetailPage(effectiveId, detailUrl);
    }
    post('YX_RESOLVED', {
      awemeId: awemeId || null,
      resolveId: resolveId || null,
      video: video || null,
      error: video ? null : (detailLastError || (detailDebug ? `debug:${detailDebug}` : null))
    });
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanSSRSoon);
  } else {
    scanSSRSoon();
  }

  function emitFromPayloadText(text) {
    if (!text || text.length > 8 * 1024 * 1024) return;
    const cleaned = text.replace(/^for\s*\(;;\);/, '');
    try {
      emitVideos(extractFromPayload(JSON.parse(cleaned)));
      return;
    } catch (_) {}
    // Some endpoints stream several JSON objects, one per line.
    for (const line of cleaned.split('\n').slice(0, 60)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try { emitVideos(extractFromPayload(JSON.parse(trimmed))); } catch (_) {}
    }
  }

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await origFetch.apply(this, args);
    try {
      const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      const len = Number(response.headers?.get?.('content-length') || 0);
      if (shouldCaptureRequest(reqUrl) && !(len > 8 * 1024 * 1024)) {
        const clone = response.clone();
        if (typeof clone.text === 'function') {
          clone.text().then(emitFromPayloadText).catch(() => {});
        } else {
          clone.json()
            .then((json) => emitVideos(extractFromPayload(json)))
            .catch(() => {});
        }
      }
    } catch (_) {}
    return response;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__yxUrl = typeof url === 'string' ? url : '';
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', function () {
      try {
        if (!shouldCaptureRequest(this.__yxUrl)) return;
        if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
          emitVideos(extractFromPayload(this.response));
          return;
        }
        if (
          (this.responseType === '' || this.responseType === 'text') &&
          this.responseText.length < 8 * 1024 * 1024
        ) {
          emitFromPayloadText(this.responseText);
        }
      } catch (_) {}
    });
    return origSend.apply(this, args);
  };
})();
