(() => {
  if (window.__DY_DL_HOOKED__) return;
  window.__DY_DL_HOOKED__ = true;

  const isTikTok = location.hostname.includes('tiktok.com');
  let lastPath = location.pathname;

  function notifyRouteChange() {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      window.postMessage({ type: 'DY_DL_RESET' }, '*');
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

  function getUserPageSecUid() {
    const m = location.pathname.match(/^\/user\/([^/?#]+)/);
    return m ? m[1] : null;
  }

  function shouldCaptureRequest(reqUrl) {
    if (!reqUrl) return false;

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

    if (!reqUrl.includes('/aweme/v1/web/') && !reqUrl.includes('/aweme/v2/web/')) {
      return false;
    }

    const userSecUid = getUserPageSecUid();
    if (userSecUid) {
      const isProfileApi =
        reqUrl.includes('/aweme/post/') ||
        reqUrl.includes('/aweme/favorite/') ||
        reqUrl.includes('/mix/aweme/');
      if (!isProfileApi) return false;
      if (reqUrl.includes('sec_user_id=') && !reqUrl.includes(`sec_user_id=${userSecUid}`)) {
        return false;
      }
      return true;
    }

    if (location.pathname.startsWith('/video/')) {
      return reqUrl.includes('/aweme/detail/');
    }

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
    if (u.startsWith('//')) return `https:${u}`;
    if (u.startsWith('http://')) return u.replace(/^http:\/\//, 'https://');
    return u;
  }

  function collectUrls(video) {
    if (!video) return [];
    const raw = [];

    // Douyin snake_case
    if (Array.isArray(video.bit_rate) && video.bit_rate.length > 0) {
      const sorted = [...video.bit_rate].sort((a, b) => (b.bit_rate || 0) - (a.bit_rate || 0));
      for (const item of sorted) {
        if (Array.isArray(item?.play_addr?.url_list)) raw.push(...item.play_addr.url_list);
      }
    }
    if (Array.isArray(video.play_addr?.url_list)) {
      raw.push(...video.play_addr.url_list);
    }

    // Douyin camelCase SSR / React Fiber
    if (Array.isArray(video.bitRateList) && video.bitRateList.length > 0) {
      const sorted = [...video.bitRateList].sort((a, b) => (b.bitRate || 0) - (a.bitRate || 0));
      for (const item of sorted) {
        const list = Array.isArray(item?.playAddr)
          ? item.playAddr.map((p) => p?.src || p)
          : item?.playAddr?.urlList || [];
        raw.push(...list);
      }
    }
    if (Array.isArray(video.playAddr)) {
      raw.push(...video.playAddr.map((p) => p?.src || p));
    }
    if (typeof video.playApi === 'string' && video.playApi) {
      raw.push(video.playApi);
    }

    // TikTok bitrateInfo / playAddr / downloadAddr
    if (Array.isArray(video.bitrateInfo) && video.bitrateInfo.length > 0) {
      const sorted = [...video.bitrateInfo].sort((a, b) => (b.Bitrate || 0) - (a.Bitrate || 0));
      for (const item of sorted) {
        const list = item?.PlayAddr?.UrlList || item?.PlayAddr?.urlList || [];
        if (Array.isArray(list)) raw.push(...list);
      }
    }
    if (typeof video.playAddr === 'string' && video.playAddr) {
      raw.push(video.playAddr);
    } else if (Array.isArray(video.playAddr?.UrlList)) {
      raw.push(...video.playAddr.UrlList);
    } else if (Array.isArray(video.playAddr?.urlList)) {
      raw.push(...video.playAddr.urlList);
    }
    if (typeof video.downloadAddr === 'string' && video.downloadAddr) {
      raw.push(video.downloadAddr);
    } else if (Array.isArray(video.downloadAddr?.UrlList)) {
      raw.push(...video.downloadAddr.UrlList);
    }

    const unique = [];
    const seen = new Set();
    for (const u of raw) {
      const nu = normalizeUrl(u);
      if (nu && !seen.has(nu)) {
        seen.add(nu);
        unique.push(nu);
      }
    }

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

    const rawTs = Number(item.create_time ?? item.createTime);
    const createTime =
      Number.isFinite(rawTs) && rawTs > 0
        ? rawTs > 1e12
          ? Math.floor(rawTs / 1000)
          : rawTs
        : null;

    return {
      id: String(id),
      author:
        item.author?.nickname ||
        item.authorInfo?.nickname ||
        item.author?.uniqueId ||
        (isTikTok ? 'tiktok_author' : 'douyin_author'),
      desc: (item.desc || '').trim(),
      cover: pickCoverUrl(item.video),
      createTime,
      url: urls[0],
      urls
    };
  }

  function extractFromPayload(data) {
    if (!data || typeof data !== 'object') return [];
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
    window.postMessage({ type: 'DY_DL_VIDEOS', videos }, '*');
  }

  function scanObjectForAweme(root, targetId, maxDepth = 7) {
    const found = [];
    const visited = new Set();

    function walk(obj, depth) {
      if (!obj || typeof obj !== 'object' || depth > maxDepth || visited.has(obj)) return;
      visited.add(obj);

      if ((obj.aweme_id || obj.awemeId || obj.id) && obj.video) {
        const v = toVideoObj(obj);
        if (v && (!targetId || v.id === targetId)) {
          found.push(v);
        }
      }

      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length && i < 200; i++) {
          walk(obj[i], depth + 1);
        }
      } else {
        const keys = Object.keys(obj);
        for (let i = 0; i < keys.length && i < 80; i++) {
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

    if (isTikTok) {
      try {
        const uniEl = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
        if (uniEl && uniEl.textContent) {
          const json = JSON.parse(uniEl.textContent);
          found.push(...scanObjectForAweme(json, targetId, 9));
        }
      } catch (_) {}

      try {
        const sigiEl = document.getElementById('SIGI_STATE');
        if (sigiEl && sigiEl.textContent) {
          const json = JSON.parse(sigiEl.textContent);
          found.push(...scanObjectForAweme(json, targetId, 9));
        }
      } catch (_) {}

      return found;
    }

    try {
      const renderEl = document.getElementById('RENDER_DATA');
      if (renderEl && renderEl.textContent) {
        const json = JSON.parse(decodeURIComponent(renderEl.textContent));
        found.push(...scanObjectForAweme(json, targetId, 9));
      }
    } catch (_) {}

    try {
      if (window._ROUTER_DATA) {
        found.push(...scanObjectForAweme(window._ROUTER_DATA, targetId, 9));
      }
    } catch (_) {}

    try {
      if (Array.isArray(self.__pace_f)) {
        for (const chunk of self.__pace_f) {
          if (Array.isArray(chunk) && typeof chunk[1] === 'string' && chunk[1].includes('aweme')) {
            const text = chunk[1];
            const jsonStart = text.indexOf('{');
            if (jsonStart >= 0) {
              try {
                const parsed = JSON.parse(text.slice(jsonStart));
                found.push(...scanObjectForAweme(parsed, targetId, 9));
              } catch (_) {}
            }
          }
        }
      }
    } catch (_) {}

    return found;
  }

  function resolveFromReactFiberByElement(el, awemeId = null) {
    if (!el) return null;
    const fiberKey = Object.keys(el).find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    if (!fiberKey) return null;

    let fiber = el[fiberKey];
    for (let i = 0; i < 18 && fiber; i++) {
      const props = fiber.memoizedProps;
      if (props && typeof props === 'object') {
        const hits = scanObjectForAweme(props, awemeId, 5);
        if (hits.length > 0) return hits[0];
      }
      fiber = fiber.return;
    }
    return null;
  }

  function resolveFromReactFiber(awemeId) {
    const link =
      document.querySelector(`a[href*="/video/${awemeId}"]`) ||
      document.querySelector(`a[href*="modal_id=${awemeId}"]`);
    return resolveFromReactFiberByElement(link, awemeId);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.type !== 'DY_DL_RESOLVE') return;
    const { awemeId, resolveId } = event.data;

    let video = null;
    if (resolveId) {
      const targetEl = document.querySelector(`[data-dy-dl-resolve-id="${resolveId}"]`);
      video = resolveFromReactFiberByElement(targetEl, awemeId || null);
    }
    if (!video && awemeId) {
      video = resolveFromReactFiber(awemeId);
    }
    if (!video && awemeId) {
      const ssrHits = scanSSRData(awemeId);
      if (ssrHits.length > 0) video = ssrHits[0];
    }

    window.postMessage({
      type: 'DY_DL_RESOLVED',
      awemeId: awemeId || null,
      resolveId: resolveId || null,
      video: video || null
    }, '*');
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => emitVideos(scanSSRData()), 600);
    });
  } else {
    setTimeout(() => emitVideos(scanSSRData()), 600);
  }

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await origFetch.apply(this, args);
    try {
      const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      if (shouldCaptureRequest(reqUrl)) {
        const clone = response.clone();
        clone.json().then((json) => {
          emitVideos(extractFromPayload(json));
        }).catch(() => {});
      }
    } catch (_) {}
    return response;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__dyUrl = typeof url === 'string' ? url : '';
    return origOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', function () {
      try {
        if (
          shouldCaptureRequest(this.__dyUrl) &&
          (this.responseType === '' || this.responseType === 'text')
        ) {
          const json = JSON.parse(this.responseText);
          emitVideos(extractFromPayload(json));
        }
      } catch (_) {}
    });
    return origSend.apply(this, args);
  };
})();
