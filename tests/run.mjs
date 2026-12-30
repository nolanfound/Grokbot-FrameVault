import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = root;
const injectCode = fs.readFileSync(path.join(src, 'inject.js'), 'utf8');
const backgroundCode = fs.readFileSync(path.join(src, 'background.js'), 'utf8');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log(`ok - ${name}`);
}

function loadInject({ hostname, pathname = '/', initialState = null, fetchPayload = null, detailHtml = null, detailStatus = 200, fetchCounter = null, document: customDocument = null, performance: customPerformance = null }) {
  const messages = [];
  const handlers = {};
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    URL,
    atob,
    location: {
      hostname,
      pathname,
      search: '',
      href: `https://${hostname}${pathname}`,
      origin: `https://${hostname}`
    },
    history: { pushState() {}, replaceState() {} },
    document: customDocument || {
      readyState: 'complete',
      title: 'test',
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    performance: customPerformance,
    XMLHttpRequest: class {
      open() {}
      send() {}
      addEventListener() {}
    },
    fetch: async () => {
      if (fetchCounter) fetchCounter.count++;
      return {
      ok: detailStatus >= 200 && detailStatus < 300,
      status: detailStatus,
      headers: { get: () => 'application/json' },
      text: async () => detailHtml || '',
      clone() {
        return { json: async () => fetchPayload };
      }
      };
    },
    postMessage(msg) { messages.push(msg); },
    addEventListener(type, fn) { handlers[type] = fn; }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  if (initialState) sandbox.__INITIAL_STATE__ = initialState;
  vm.createContext(sandbox);
  vm.runInContext(injectCode, sandbox);
  return { sandbox, messages, handlers };
}

const tick = () => new Promise((r) => setTimeout(r, 30));

// ---- Douyin feed payload ----
{
  const payload = {
    aweme_list: [{
      aweme_id: '7300000000000000001',
      desc: '测试抖音视频',
      create_time: 1767000000,
      author: { nickname: '作者甲' },
      video: {
        duration: 31000,
        cover: { url_list: ['https://p3.douyinpic.com/cover.jpg'] },
        bit_rate: [
          { bit_rate: 800000, play_addr: { url_list: ['https://v3.douyinvod.com/low.mp4'] } },
          { bit_rate: 2400000, play_addr: { url_list: ['https://v3.douyinvod.com/high.mp4'] } }
        ],
        play_addr: { url_list: ['https://www.douyin.com/aweme/v1/play/?video_id=x'] }
      }
    }]
  };
  const { sandbox, messages } = loadInject({
    hostname: 'www.douyin.com', pathname: '/jingxuan', fetchPayload: payload
  });
  await sandbox.fetch('https://www.douyin.com/aweme/v1/web/aweme/post/?sec_user_id=x');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('douyin: captured', Boolean(v));
  ok('douyin: highest bitrate first', v.url === 'https://v3.douyinvod.com/high.mp4');
  ok('douyin: platform/author/duration', v.platform === 'douyin' && v.author === '作者甲' && v.duration === 31);
}

// ---- TikTok item list ----
{
  const payload = {
    itemList: [{
      id: '7300000000000000002',
      desc: 'tiktok test',
      createTime: 1767000000,
      author: { nickname: 'creator', uniqueId: 'creator1' },
      video: {
        duration: 15,
        cover: 'https://p16.tiktokcdn.com/cover.jpg',
        bitrateInfo: [{
          Bitrate: 1500000,
          PlayAddr: { UrlList: ['https://v16.tiktokcdn.com/video.mp4'] }
        }],
        playAddr: 'https://v16.tiktokcdn.com/video.mp4'
      }
    }]
  };
  const { sandbox, messages } = loadInject({
    hostname: 'www.tiktok.com', pathname: '/@creator1', fetchPayload: payload
  });
  await sandbox.fetch('https://www.tiktok.com/api/post/item_list/?secUid=x');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('tiktok: captured', Boolean(v));
  ok('tiktok: url + platform', v.url.includes('tiktokcdn.com') && v.platform === 'tiktok');
}

// ---- Xiaohongshu detail state, dynamic stream keys ----
{
  const noteId = '65a1b2c3d4e5f60718293a4b';
  const initialState = {
    note: {
      noteDetailMap: {
        [noteId]: {
          note: {
            noteId,
            type: 'video',
            title: '小红书测试笔记',
            desc: '描述',
            time: 1767000000000,
            user: { nickname: '博主乙' },
            imageList: [{ urlDefault: 'https://sns-img-qc.xhscdn.com/cover.jpg' }],
            video: {
              capa: { duration: 42000 },
              media: {
                stream: {
                  EF5: [{
                    masterUrl: 'http://sns-video-hw.xhscdn.com/stream/110/258/hevc.mp4',
                    backupUrls: [],
                    width: 1080, height: 1920, format: 'mp4',
                    videoCodec: 'h265', audioChannels: 2, videoBitrate: 3000000
                  }],
                  EF4: [{
                    masterUrl: 'http://sns-video-bd.xhscdn.com/stream/110/258/avc.mp4',
                    backupUrls: ['http://sns-video-qc.xhscdn.com/stream/110/258/avc.mp4?sign=x'],
                    width: 720, height: 1280, format: 'mp4',
                    videoCodec: 'h264', audioChannels: 2, videoBitrate: 1500000
                  }]
                }
              }
            }
          }
        },
        imageNote: {
          note: {
            noteId: '65a1b2c3d4e5f60718293a4c',
            type: 'normal',
            title: '图文笔记',
            user: { nickname: '博主丙' },
            imageList: [{ urlDefault: 'https://sns-img-qc.xhscdn.com/a.jpg' }]
          }
        }
      }
    }
  };
  const { sandbox, messages, handlers } = loadInject({
    hostname: 'www.xiaohongshu.com',
    pathname: `/explore/${noteId}`,
    initialState
  });
  handlers.message({
    source: vm.runInContext('window', sandbox),
    origin: 'https://www.xiaohongshu.com',
    data: { type: 'YX_RESOLVE', awemeId: noteId, resolveId: 'r_1' }
  });
  const resolved = messages.find((m) => m.type === 'YX_RESOLVED')?.video;
  ok('xiaohongshu: resolved from initial state', Boolean(resolved));
  ok('xiaohongshu: h264 preferred over h265', resolved.url.includes('avc.mp4'));
  ok('xiaohongshu: http upgraded to https', resolved.url.startsWith('https://'));
  ok('xiaohongshu: backup url kept', resolved.urls.length === 3);
  ok('xiaohongshu: author/title/duration', resolved.author === '博主乙' && resolved.desc.includes('小红书测试笔记') && resolved.duration === 42);
  ok('xiaohongshu: platform tag', resolved.platform === 'xiaohongshu');
}

// ---- Xiaohongshu feed API note_card ----
{
  const payload = {
    data: {
      items: [{
        id: '65a1b2c3d4e5f60718293a4d',
        model_type: 'note',
        note_card: {
          note_id: '65a1b2c3d4e5f60718293a4d',
          type: 'video',
          display_title: '信息流视频',
          user: { nickname: '博主丁' },
          cover: { url_default: 'https://sns-img-qc.xhscdn.com/c.jpg' },
          video: {
            media: {
              stream: {
                h264: [{
                  masterUrl: 'https://sns-video-al.xhscdn.com/stream/feed.mp4',
                  width: 720, height: 960, format: 'mp4', audioChannels: 1
                }]
              }
            }
          }
        }
      }]
    }
  };
  const { sandbox, messages } = loadInject({
    hostname: 'www.xiaohongshu.com', pathname: '/explore', fetchPayload: payload
  });
  await sandbox.fetch('https://edith.xiaohongshu.com/api/sns/web/v1/homefeed');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('xiaohongshu feed: note_card captured', Boolean(v) && v.author === '博主丁');
}

// ---- Background: spoofed URLs rejected, valid download named ----
{
  const listeners = {};
  const downloads = [];
  const sessionStore = {};
  const localStore = {};
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(fn) { listeners.message = fn; } },
      sendMessage: async () => {}
    },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener(fn) { listeners.filename = fn; } },
      onChanged: { addListener() {}, removeListener() {} },
      search: async () => [{ state: 'complete' }],
      download: async (opts) => { downloads.push(opts); return 1; }
    },
    storage: {
      local: {
        get: async (key) => {
          const settings = { downloadDir: '影匣/{platform}/{author}', saveAs: false, coverWithVideo: true, captionWithVideo: true };
          if (Array.isArray(key)) return settings;
          return { [key]: localStore[key] };
        },
        set: async (obj) => Object.assign(localStore, obj),
        remove: async (key) => { delete localStore[key]; }
      },
      session: {
        get: async () => sessionStore,
        set: async (obj) => Object.assign(sessionStore, obj)
      }
    },
    tabs: {
      onRemoved: { addListener() {} },
      onUpdated: { addListener() {} }
    }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController, TextEncoder, btoa, atob,
    fetch: async (url) => ({
      ok: true,
      url,
      headers: { get: () => 'video/mp4' }
    })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);

  const sender = { tab: { id: 7, url: 'https://www.xiaohongshu.com/explore/abc' } };
  const call = (msg, from = sender) =>
    new Promise((resolve) => listeners.message(msg, from, resolve));

  const spoof = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '65a1b2c3d4e5f60718293a4b', platform: 'xiaohongshu',
      author: 'x', url: 'https://evil.example.com/payload.mp4',
      urls: ['https://evil.example.com/payload.mp4']
    }
  });
  ok('background: arbitrary URL rejected', spoof.ok === false && downloads.length === 0);

  const good = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '65a1b2c3d4e5f60718293a4b', platform: 'xiaohongshu',
      author: '博主/乙', createTime: 1767000000,
      url: 'https://sns-video-bd.xhscdn.com/stream/a.mp4',
      urls: ['https://sns-video-bd.xhscdn.com/stream/a.mp4'],
      cover: 'https://sns-img-qc.xhscdn.com/cover.jpg',
      desc: '充气桨板测评 #SUP',
      pageUrl: 'https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b?xsec_token=secret'
    }
  });
  await tick();
  ok('background: valid xhs download starts', good.ok === true && downloads.length === 3);
  const captionDl = downloads.find((d) => d.filename.endsWith('.txt'));
  const coverDl = downloads.find((d) => d.filename.endsWith('_cover.jpg'));
  ok('background: cover downloaded alongside with paired name',
    coverDl && coverDl.filename === downloads[0].filename.replace(/\.mp4$/, '_cover.jpg'));
  ok('background: caption txt paired name',
    captionDl && captionDl.filename === downloads[0].filename.replace(/\.mp4$/, '.txt'));
  const captionText = captionDl?.url?.includes(';base64,')
    ? Buffer.from(captionDl.url.split(';base64,')[1], 'base64').toString('utf8')
    : '';
  ok('background: caption contains desc and clean link',
    captionText.includes('充气桨板测评') &&
    captionText.includes('https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b') &&
    !captionText.includes('xsec_token'));
  const hist = await call({ type: 'GET_DOWNLOADED' });
  ok('background: download recorded in history',
    hist.ok === true && hist.keys.includes('xiaohongshu:65a1b2c3d4e5f60718293a4b'));
  const histList = await call({ type: 'GET_HISTORY' });
  const entry = histList.entries?.[0];
  ok('background: history entry has cover/author/filename for the history view',
    entry && entry.cover.includes('xhscdn.com') && entry.author === '博主/乙' &&
    entry.filename.endsWith('.mp4') && entry.pageUrl.includes('/explore/'));
  ok(
    'background: filename has platform/author/date',
    /^影匣\/xiaohongshu\/博主_乙\/xiaohongshu_博主_乙_\d{6}_[a-z0-9]{6}\.mp4$/.test(downloads[0].filename)
  );

  const cover = await call({
    type: 'DOWNLOAD_COVER',
    video: {
      id: '65a1b2c3d4e5f60718293a4b', platform: 'xiaohongshu',
      author: '博主乙', createTime: 1767000000,
      url: 'https://sns-video-bd.xhscdn.com/stream/a.mp4',
      urls: ['https://sns-video-bd.xhscdn.com/stream/a.mp4'],
      cover: 'https://sns-img-qc.xhscdn.com/cover.webp?sign=x'
    }
  });
  ok('background: cover download starts', cover.ok === true && downloads.length === 4);
  ok(
    'background: cover filename',
    /^影匣\/xiaohongshu\/博主乙\/xiaohongshu_博主乙_\d{6}_[a-z0-9]{6}_cover\.webp$/.test(downloads[3].filename)
  );

  const wrongPlatform = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '123', platform: 'douyin', author: 'x',
      url: 'https://v3.douyinvod.com/a.mp4', urls: ['https://v3.douyinvod.com/a.mp4']
    }
  });
  ok('background: platform mismatch with tab rejected', wrongPlatform.ok === false);
}


// ---- Instagram media payload ----
{
  const payload = { items: [{
    code: 'Cabc123_-XY', media_type: 2, taken_at: 1767000000,
    user: { username: 'creator.ig' },
    caption: { text: 'ig reel test' },
    video_duration: 14.6,
    image_versions2: { candidates: [{ url: 'https://scontent.cdninstagram.com/cover.jpg', width: 720, height: 1280 }] },
    video_versions: [
      { url: 'https://scontent.cdninstagram.com/small.mp4', width: 360, height: 640 },
      { url: 'https://scontent.cdninstagram.com/large.mp4', width: 720, height: 1280 }
    ]
  }] };
  const { sandbox, messages } = loadInject({ hostname: 'www.instagram.com', pathname: '/reels/', fetchPayload: payload });
  await sandbox.fetch('https://www.instagram.com/api/v1/clips/home/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: captured largest video_version',
    v?.url === 'https://scontent.cdninstagram.com/large.mp4' && v.platform === 'instagram');
  ok('instagram: id/author/desc/cover',
    v.id === 'Cabc123_-XY' && v.author === 'creator.ig' &&
    v.desc === 'ig reel test' && v.cover.includes('cdninstagram.com'));
}

// ---- LinkedIn voyager payload ----
{
  const payload = { elements: [{
    entityUrn: 'urn:li:activity:7300000000000000009',
    actor: { name: { text: 'Creator LI' } },
    commentary: { text: 'linkedin video test' },
    videoPlayMetadata: { progressiveStreams: [
      { bitRate: 800000, streamingLocations: [{ url: 'https://dms.licdn.com/playlist/vid/low.mp4?e=1' }] },
      { bitRate: 2400000, streamingLocations: [{ url: 'https://dms.licdn.com/playlist/vid/high.mp4?e=2' }] }
    ] }
  }] };
  const { sandbox, messages } = loadInject({ hostname: 'www.linkedin.com', pathname: '/feed/', fetchPayload: payload });
  await sandbox.fetch('https://www.linkedin.com/voyager/api/feed/updates');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('linkedin: captured highest-bitrate progressive mp4',
    v?.url === 'https://dms.licdn.com/playlist/vid/high.mp4?e=2' && v.platform === 'linkedin');
  ok('linkedin: activity id/author/pageUrl',
    v.id === '7300000000000000009' && v.author === 'Creator LI' &&
    v.pageUrl === 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000009/');
}

// ---- Detail-page auto-resolve (card click without opening the video) ----
{
  const detail = {
    aweme_detail: {
      aweme_id: '7300000000000000099', desc: '详情页抖音', create_time: 1767000000,
      author: { nickname: '作者丙' },
      video: { duration: 20000, cover: { url_list: ['https://p3.douyinpic.com/c.jpg'] },
        play_addr: { url_list: ['https://v3.douyinvod.com/detail.mp4'] } }
    }
  };
  const html = `<script id="RENDER_DATA" type="application/json">${encodeURIComponent(JSON.stringify(detail))}</script>`;
  const { sandbox, messages, handlers } = loadInject({ hostname: 'www.douyin.com', pathname: '/jingxuan', detailHtml: html });
  await handlers.message({ source: vm.runInContext('window', sandbox), origin: 'https://www.douyin.com',
    data: { type: 'YX_RESOLVE', awemeId: '7300000000000000099', resolveId: 'r_dy', detailUrl: 'https://www.douyin.com/video/7300000000000000099' } });
  const v = messages.find((m) => m.type === 'YX_RESOLVED')?.video;
  ok('detail resolve: douyin RENDER_DATA', v?.url === 'https://v3.douyinvod.com/detail.mp4' && v?.pageUrl === 'https://www.douyin.com/video/7300000000000000099');
}
{
  const noteId = '65f0a1b2c3d4e5f60718293a';
  const state = { note: { noteDetailMap: { [noteId]: { note: {
    noteId, displayTitle: '详情页小红书', time: 1767000000000,
    user: { nickname: '作者丁' },
    cover: { urlDefault: 'https://sns-img.xhscdn.com/c.jpg' },
    video: { media: { stream: { EF4: [{ masterUrl: 'https://sns-video.xhscdn.com/detail.mp4', format: 'mp4', videoCodec: 'h264', audioChannels: 2, width: 720, height: 1280 }] } } }
  } } } } };
  const html = `<script>window.__INITIAL_STATE__=${JSON.stringify(state).replace('"time":1767000000000', '"time":1767000000000,"extra":undefined')}</script>`;
  const { sandbox, messages, handlers } = loadInject({ hostname: 'www.xiaohongshu.com', pathname: '/explore', detailHtml: html });
  await handlers.message({ source: vm.runInContext('window', sandbox), origin: 'https://www.xiaohongshu.com',
    data: { type: 'YX_RESOLVE', awemeId: noteId, resolveId: 'r_xhs', detailUrl: `https://www.xiaohongshu.com/explore/${noteId}?xsec_token=SECRET` } });
  const v = messages.find((m) => m.type === 'YX_RESOLVED')?.video;
  ok('detail resolve: xiaohongshu INITIAL_STATE + token stripped',
    v?.url === 'https://sns-video.xhscdn.com/detail.mp4' && !v?.pageUrl.includes('xsec_token'));
}
{
  const detail = { __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: {
    id: '7300000000000000088', desc: '详情页 TikTok', createTime: 1767000000,
    author: { nickname: '作者戊', uniqueId: 'creator5' },
    video: { duration: 18, cover: 'https://p16.tiktokcdn.com/c.jpg', playAddr: 'https://v16.tiktokcdn.com/detail.mp4' }
  } } } } };
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(detail)}</script>`;
  const { sandbox, messages, handlers } = loadInject({ hostname: 'www.tiktok.com', pathname: '/foryou', detailHtml: html });
  await handlers.message({ source: vm.runInContext('window', sandbox), origin: 'https://www.tiktok.com',
    data: { type: 'YX_RESOLVE', awemeId: '7300000000000000088', resolveId: 'r_tt', detailUrl: 'https://www.tiktok.com/@creator5/video/7300000000000000088' } });
  const v = messages.find((m) => m.type === 'YX_RESOLVED')?.video;
  ok('detail resolve: tiktok universal data', v?.url === 'https://v16.tiktokcdn.com/detail.mp4');
}


{
  const counter = { count: 0 };
  const { sandbox, messages, handlers } = loadInject({
    hostname: 'www.douyin.com', pathname: '/jingxuan',
    detailHtml: '<html></html>', detailStatus: 403, fetchCounter: counter
  });
  const src = vm.runInContext('window', sandbox);
  await handlers.message({ source: src, origin: 'https://www.douyin.com',
    data: { type: 'YX_RESOLVE', awemeId: '7300000000000000077', resolveId: 'r_risk1' } });
  const first = messages.filter((m) => m.type === 'YX_RESOLVED').at(-1);
  await handlers.message({ source: src, origin: 'https://www.douyin.com',
    data: { type: 'YX_RESOLVE', awemeId: '7300000000000000066', resolveId: 'r_risk2' } });
  const second = messages.filter((m) => m.type === 'YX_RESOLVED').at(-1);
  ok('anti-risk: 403 stops and cools down, no retry fetch',
    first.error === 'risk' && second.error === 'cooldown' && counter.count === 1);
}


// ---- Xiaohongshu detail resolve with huge state (direct lookup) ----
{
  const noteId = '65f0a1b2c3d4e5f60718293b';
  const filler = {};
  for (let i = 0; i < 4000; i++) filler[`k${i}`] = { a: { b: { c: i } }, list: [1, 2, 3] };
  const state = { feed: filler, note: { noteDetailMap: { [noteId]: { note: {
    noteId, displayTitle: '大状态小红书', time: 1767000000000,
    user: { nickname: '作者己' },
    cover: { urlDefault: 'https://sns-img.xhscdn.com/c2.jpg' },
    video: { mediaV2: JSON.stringify({ stream: { EF4: [{ masterUrl: 'https://sns-video.xhscdn.com/big.mp4', format: 'mp4', videoCodec: 'h264', audioChannels: 2, width: 720, height: 1280 }] } }) }
  } } } } };
  const html = `<script>window.__INITIAL_STATE__=JSON.parse(${JSON.stringify(JSON.stringify(state))})</script>`;
  const { sandbox, messages, handlers } = loadInject({ hostname: 'www.xiaohongshu.com', pathname: '/explore', detailHtml: html });
  await handlers.message({ source: vm.runInContext('window', sandbox), origin: 'https://www.xiaohongshu.com',
    data: { type: 'YX_RESOLVE', awemeId: noteId, resolveId: 'r_xhs_big', detailUrl: `https://www.xiaohongshu.com/explore/${noteId}?xsec_token=SECRET` } });
  const v = messages.find((m) => m.type === 'YX_RESOLVED')?.video;
  ok('detail resolve: xiaohongshu huge JSON.parse state via direct lookup',
    v?.url === 'https://sns-video.xhscdn.com/big.mp4');
}


// ---- Xiaohongshu profile list placeholder (no stream in list payload) ----
{
  const noteId = '65f0a1b2c3d4e5f60718293c';
  const payload = { data: { notes: [{
    id: noteId, xsec_token: 'TOK123',
    note_card: {
      note_id: noteId, type: 'video', display_title: '主页列表视频',
      user: { nickname: '作者庚' },
      cover: { url_default: 'https://sns-img.xhscdn.com/profile.jpg' }
    }
  }] } };
  const { sandbox, messages } = loadInject({
    hostname: 'www.xiaohongshu.com', pathname: '/user/profile/abc', fetchPayload: payload
  });
  await sandbox.fetch('https://edith.xiaohongshu.com/api/sns/web/v1/user_posted?user_id=abc');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('xiaohongshu: profile placeholder captured with detail token',
    v?.needsResolve === true && v?.url === '' &&
    v?.detailUrl.includes('xsec_token=TOK123') && !v?.pageUrl.includes('xsec_token'));
}


// ---- Xiaohongshu originVideoKey + brace-walk state parsing ----
{
  const noteId = '65f0a1b2c3d4e5f60718293d';
  const state = { note: { noteDetailMap: { [noteId]: { note: {
    noteId, type: 'video', displayTitle: '含</script>标签的标题', time: 1767000000000,
    user: { nickname: '作者辛' },
    video: { consumer: { originVideoKey: 'stream/origin123.mp4' } }
  } } } } };
  const html = `<script>window.__INITIAL_STATE__=${JSON.stringify(state)}</script><script>var x=1;</script>`;
  const { sandbox, messages, handlers } = loadInject({ hostname: 'www.xiaohongshu.com', pathname: '/user/profile/abc', detailHtml: html });
  await handlers.message({ source: vm.runInContext('window', sandbox), origin: 'https://www.xiaohongshu.com',
    data: { type: 'YX_RESOLVE', awemeId: noteId, resolveId: 'r_xhs_origin', detailUrl: `https://www.xiaohongshu.com/explore/${noteId}?xsec_token=TOK` } });
  const v = messages.find((m) => m.type === 'YX_RESOLVED')?.video;
  ok('detail resolve: xiaohongshu originVideoKey via brace-walk',
    v?.url === 'https://sns-video-bd.xhscdn.com/stream/origin123.mp4');
}


// ---- TikTok highest bitrate wins over default playAddr ----
{
  const payload = { itemList: [{
    id: '7300000000000000001', desc: 'quality test',
    author: { uniqueId: 'tester' },
    video: {
      duration: 30,
      playAddr: 'https://v16.tiktokcdn-us.com/default540.mp4',
      bitrateInfo: [
        { Bitrate: 500000, PlayAddr: { UrlList: ['https://v16.tiktokcdn-us.com/low.mp4'] } },
        { Bitrate: 3000000, PlayAddr: { UrlList: ['https://v16.tiktokcdn-us.com/high1080.mp4'] } }
      ]
    }
  }] };
  const { sandbox, messages } = loadInject({ hostname: 'www.tiktok.com', pathname: '/explore', fetchPayload: payload });
  await sandbox.fetch('https://www.tiktok.com/api/explore/item_list/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('tiktok: highest bitrate selected first', v?.url === 'https://v16.tiktokcdn-us.com/high1080.mp4');
}


// ---- TikTok EU CDN capture ----
{
  const payload = { itemList: [{
    id: '7300000000000000002', desc: 'eu cdn', author: { uniqueId: 'euuser' },
    video: { duration: 12, playAddr: 'https://v45.tiktokcdn-eu.com/video.mp4' }
  }] };
  const { sandbox, messages } = loadInject({ hostname: 'www.tiktok.com', pathname: '/foryou', fetchPayload: payload });
  await sandbox.fetch('https://www.tiktok.com/api/recommend/item_list/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('tiktok: eu cdn captured', v?.url === 'https://v45.tiktokcdn-eu.com/video.mp4');
}

// ---- Douyin snssdk / toutiaocdn capture ----
{
  const payload = { aweme_list: [{
    aweme_id: '7300000000000000001', desc: 'snssdk', author: { nickname: 'a' },
    video: { play_addr: { url_list: [
      'https://aweme.snssdk.com/aweme/v1/play/?video_id=x',
      'https://v9-dy.toutiaocdn.com/video.mp4'
    ] } }
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.douyin.com', pathname: '/jingxuan', fetchPayload: payload
  });
  await sandbox.fetch('https://www.douyin.com/aweme/v1/web/tab/feed/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('douyin: snssdk and toutiaocdn captured',
    Boolean(v) && v.urls.some((u) => u.includes('snssdk.com')) &&
    v.urls.some((u) => u.includes('toutiaocdn.com')));
}

// ---- Instagram GraphQL video_url fallback ----
{
  const payload = { data: { shortcode_media: {
    shortcode: 'CvideoUrlOnly',
    video_url: 'https://instagram.fsaw2-2.fna.fbcdn.net/o1/v.mp4',
    display_url: 'https://instagram.fsaw2-3.fna.fbcdn.net/cover.jpg',
    owner: { username: 'gqluser' },
    edge_media_to_caption: { edges: [{ node: { text: 'gql caption' } }] },
    video_duration: 12, taken_at_timestamp: 1767000000, is_video: true
  } } };
  const { sandbox, messages } = loadInject({
    hostname: 'www.instagram.com', pathname: '/reel/CvideoUrlOnly/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.instagram.com/graphql/query/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: graphql video_url fallback',
    v?.url === 'https://instagram.fsaw2-2.fna.fbcdn.net/o1/v.mp4' &&
    v.id === 'CvideoUrlOnly' && v.author === 'gqluser');
}

// ---- Instagram video_versions still wins over video_url ----
{
  const payload = { items: [{
    code: 'CbothFields',
    user: { username: 'both' },
    video_url: 'https://scontent.cdninstagram.com/low.mp4',
    video_versions: [
      { url: 'https://scontent.cdninstagram.com/small.mp4', width: 360, height: 640 },
      { url: 'https://scontent.cdninstagram.com/large.mp4', width: 720, height: 1280 }
    ]
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.instagram.com', pathname: '/reels/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.instagram.com/api/v1/clips/home/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: video_versions preferred over video_url',
    v?.url === 'https://scontent.cdninstagram.com/large.mp4');
}

// ---- Xiaohongshu m3u8 is not treated as a direct MP4 ----
{
  const payload = { data: { items: [{
    id: '65a1b2c3d4e5f60718293a4d',
    note_card: {
      note_id: '65a1b2c3d4e5f60718293a4d', type: 'video', display_title: 'hls',
      user: { nickname: 'x' },
      video: { media: { stream: { h264: [{
        masterUrl: 'https://sns-video-al.xhscdn.com/stream/feed.m3u8',
        format: 'm3u8', audioChannels: 1
      }] } } }
    }
  }] } };
  const { sandbox, messages } = loadInject({
    hostname: 'www.xiaohongshu.com', pathname: '/explore', fetchPayload: payload
  });
  await sandbox.fetch('https://edith.xiaohongshu.com/api/sns/web/v1/homefeed');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('xiaohongshu: m3u8-only note is not a direct mp4 url',
    !v || (!v.url && v.needsResolve === true) || !(v.urls || []).some((u) => u.includes('.m3u8')));
}

{
  const payload = { data: { items: [{
    id: '65a1b2c3d4e5f60718293a4e',
    note_card: {
      note_id: '65a1b2c3d4e5f60718293a4e', type: 'video', display_title: 'mixed',
      user: { nickname: 'x' },
      video: { media: { stream: {
        hls: [{ masterUrl: 'https://sns-video-al.xhscdn.com/stream/feed.m3u8', format: 'm3u8' }],
        h264: [{ masterUrl: 'https://sns-video-al.xhscdn.com/stream/feed.mp4', format: 'mp4', audioChannels: 1 }]
      } } }
    }
  }] } };
  const { sandbox, messages } = loadInject({
    hostname: 'www.xiaohongshu.com', pathname: '/explore', fetchPayload: payload
  });
  await sandbox.fetch('https://edith.xiaohongshu.com/api/sns/web/v1/homefeed');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('xiaohongshu: progressive mp4 preferred over m3u8',
    v?.url === 'https://sns-video-al.xhscdn.com/stream/feed.mp4' &&
    !(v.urls || []).some((u) => u.includes('.m3u8')));
}

// ---- Background whitelist + Windows filename rules ----
{
  const listeners = {};
  const downloads = [];
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(fn) { listeners.message = fn; } },
      sendMessage: async () => {}
    },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener(fn) { listeners.filename = fn; } },
      onChanged: { addListener() {}, removeListener() {} },
      search: async () => [{ state: 'complete' }],
      download: async (opts) => { downloads.push(opts); return downloads.length; }
    },
    storage: {
      local: {
        get: async () => ({ downloadDir: '影匣/{platform}/{author}', saveAs: false }),
        set: async () => {},
        remove: async () => {}
      },
      session: { get: async () => ({}), set: async () => {} }
    },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController,
    fetch: async (url) => ({
      ok: true, url, headers: { get: () => 'video/mp4' }
    })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);
  const call = (msg, from) => new Promise((resolve) => listeners.message(msg, from, resolve));

  ok('background: tiktokcdn-eu allowed',
    vm.runInContext("isAllowedMediaUrl('https://v45.tiktokcdn-eu.com/video.mp4')", sandbox) === true);
  ok('background: snssdk play url allowed',
    vm.runInContext("isAllowedMediaUrl('https://aweme.snssdk.com/aweme/v1/play/?video_id=x')", sandbox) === true);
  ok('background: toutiaocdn allowed',
    vm.runInContext("isAllowedMediaUrl('https://v9-dy.toutiaocdn.com/video.mp4')", sandbox) === true);
  ok('background: fbcdn reel allowed',
    vm.runInContext("isAllowedMediaUrl('https://instagram.fdxb3-2.fna.fbcdn.net/o1/v.mp4')", sandbox) === true);
  ok('background: instagram.com media allowed',
    vm.runInContext("isAllowedMediaUrl('https://www.instagram.com/v.mp4')", sandbox) === true);
  ok('background: m3u8 rejected even on allowed host',
    vm.runInContext("isAllowedMediaUrl('https://sns-video-al.xhscdn.com/stream/feed.m3u8')", sandbox) === false);
  ok('background: spoof host still rejected',
    vm.runInContext("isAllowedMediaUrl('https://evil.example.com/payload.mp4')", sandbox) === false);

  const eu = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '7300000000000000002', platform: 'tiktok', author: 'eu',
      url: 'https://v45.tiktokcdn-eu.com/video.mp4',
      urls: ['https://v45.tiktokcdn-eu.com/video.mp4']
    }
  }, { tab: { id: 8, url: 'https://www.tiktok.com/@eu/video/7300000000000000002' } });
  ok('background: tiktok eu download starts', eu.ok === true && downloads.length === 1);

  const dy = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '7300000000000000001', platform: 'douyin', author: 'dy',
      url: 'https://aweme.snssdk.com/aweme/v1/play/?video_id=x',
      urls: [
        'https://aweme.snssdk.com/aweme/v1/play/?video_id=x',
        'https://v9-dy.toutiaocdn.com/video.mp4'
      ]
    }
  }, { tab: { id: 9, url: 'https://www.douyin.com/video/7300000000000000001' } });
  ok('background: douyin snssdk/toutiaocdn download starts', dy.ok === true);

  const ig = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: 'CfbcdnVer', platform: 'instagram', author: 'ig',
      url: 'https://instagram.fdxb3-2.fna.fbcdn.net/large.mp4',
      urls: ['https://instagram.fdxb3-2.fna.fbcdn.net/large.mp4'],
      cover: 'https://www.instagram.com/cover.jpg'
    }
  }, { tab: { id: 10, url: 'https://www.instagram.com/reel/CfbcdnVer/' } });
  ok('background: instagram fbcdn download starts', ig.ok === true);

  const hls = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '65a1b2c3d4e5f60718293a4d', platform: 'xiaohongshu', author: 'x',
      url: 'https://sns-video-al.xhscdn.com/stream/feed.m3u8',
      urls: ['https://sns-video-al.xhscdn.com/stream/feed.m3u8']
    }
  }, { tab: { id: 11, url: 'https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4d' } });
  ok('background: m3u8 download rejected, no fake mp4 saved',
    hls.ok === false && !downloads.some((d) => String(d.url).includes('.m3u8')));

  ok('windows: trailing dots stripped from author',
    vm.runInContext("sanitizeFilename('file.')", sandbox) === 'file');
  ok('windows: reserved CON rewritten',
    vm.runInContext("sanitizeFilename('CON')", sandbox) === '_CON');
  ok('windows: reserved com1 with extension rewritten',
    vm.runInContext("sanitizePathSegment('COM1.txt', 'author', 40)", sandbox) === '_COM1.txt');
  ok('windows: reserved folder from {author}=CON',
    vm.runInContext("sanitizeSubdir('影匣/{platform}/{author}', { author: 'CON', platform: 'douyin' })", sandbox)
      === '影匣/douyin/_CON');
  ok('windows: trailing dot folder segment stripped',
    vm.runInContext("sanitizeSubdir('dl/{author}', { author: 'name.', platform: 'tiktok' })", sandbox)
      === 'dl/name');

  const longAuthor = 'a'.repeat(40);
  const longDir = `${'folder.'.repeat(20)}${'b'.repeat(40)}/{author}`;
  const capped = vm.runInContext(
    `buildFilename(${JSON.stringify({ author: longAuthor, platform: 'douyin', createTime: 1767000000 })}, ${JSON.stringify(longDir)})`,
    sandbox
  );
  ok('windows: relative download path capped under MAX_PATH budget',
    typeof capped === 'string' && capped.length <= 180 && capped.endsWith('.mp4'));
}

// ---- Rednote international Xiaohongshu host ----
{
  const payload = {
    data: {
      items: [{
        id: '65a1b2c3d4e5f60718293a4f',
        model_type: 'note',
        note_card: {
          note_id: '65a1b2c3d4e5f60718293a4f',
          type: 'video',
          display_title: 'rednote feed video',
          user: { nickname: 'rn_author' },
          cover: { url_default: 'https://sns-img-qc.rednotecdn.com/c.jpg' },
          video: {
            media: {
              stream: {
                h264: [{
                  masterUrl: 'https://sns-video-al.rednotecdn.com/stream/feed.mp4',
                  width: 720, height: 960, format: 'mp4', audioChannels: 1
                }]
              }
            }
          }
        }
      }]
    }
  };
  const { sandbox, messages } = loadInject({
    hostname: 'www.rednote.com', pathname: '/explore', fetchPayload: payload
  });
  await sandbox.fetch('https://webapi.rednote.com/api/sns/web/v1/homefeed');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('rednote: treated as xiaohongshu and captured',
    Boolean(v) && v.platform === 'xiaohongshu' && v.author === 'rn_author');
  ok('rednote: pageUrl stays on rednote origin',
    v?.pageUrl === 'https://www.rednote.com/explore/65a1b2c3d4e5f60718293a4f');
  ok('rednote: rednotecdn stream kept',
    v?.url === 'https://sns-video-al.rednotecdn.com/stream/feed.mp4');
}

{
  const contentCode = fs.readFileSync(path.join(src, 'content.js'), 'utf8');
  ok('content: rednote.com maps to xiaohongshu platform',
    /host\.endsWith\('xiaohongshu\.com'\) \|\| host\.endsWith\('rednote\.com'\)/.test(contentCode));
}

{
  const listeners = {};
  const downloads = [];
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(fn) { listeners.message = fn; } },
      sendMessage: async () => {}
    },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener(fn) { listeners.filename = fn; } },
      onChanged: { addListener() {}, removeListener() {} },
      search: async () => [{ state: 'complete' }],
      download: async (opts) => { downloads.push(opts); return downloads.length; }
    },
    storage: {
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
      session: { get: async () => ({}), set: async () => {} }
    },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController,
    fetch: async (url) => ({ ok: true, url, headers: { get: () => 'video/mp4' } })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);
  const call = (msg, from) => new Promise((resolve) => listeners.message(msg, from, resolve));

  ok('background: rednote tab maps to xiaohongshu',
    vm.runInContext("platformOfTabUrl('https://www.rednote.com/explore')", sandbox) === 'xiaohongshu');
  ok('background: rednote apex tab maps to xiaohongshu',
    vm.runInContext("platformOfTabUrl('https://rednote.com/explore')", sandbox) === 'xiaohongshu');
  ok('background: rednotecdn media allowed',
    vm.runInContext("isAllowedMediaUrl('https://sns-video-al.rednotecdn.com/stream/feed.mp4')", sandbox) === true);
  ok('background: rednote.com media allowed',
    vm.runInContext("isAllowedMediaUrl('https://www.rednote.com/explore/video.mp4')", sandbox) === true);

  const cleaned = vm.runInContext(`sanitizeVideo(${JSON.stringify({
    id: '65a1b2c3d4e5f60718293a4f',
    platform: 'xiaohongshu',
    author: 'rn_author',
    url: 'https://sns-video-al.rednotecdn.com/stream/feed.mp4',
    urls: ['https://sns-video-al.rednotecdn.com/stream/feed.mp4'],
    cover: 'https://sns-img-qc.rednotecdn.com/c.jpg',
    pageUrl: 'https://www.rednote.com/explore/65a1b2c3d4e5f60718293a4f',
    detailUrl: 'https://www.rednote.com/explore/65a1b2c3d4e5f60718293a4f?xsec_token=TOK'
  })}, 'xiaohongshu')`, sandbox);
  ok('background: rednote pageUrl and detailUrl kept',
    cleaned?.pageUrl === 'https://www.rednote.com/explore/65a1b2c3d4e5f60718293a4f' &&
    cleaned?.detailUrl.includes('www.rednote.com/explore/') &&
    cleaned?.cover.includes('rednotecdn.com'));

  const dl = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '65a1b2c3d4e5f60718293a4f', platform: 'xiaohongshu', author: 'rn_author',
      url: 'https://sns-video-al.rednotecdn.com/stream/feed.mp4',
      urls: ['https://sns-video-al.rednotecdn.com/stream/feed.mp4']
    }
  }, { tab: { id: 12, url: 'https://www.rednote.com/explore/65a1b2c3d4e5f60718293a4f' } });
  ok('background: rednote download starts', dl.ok === true && downloads.length === 1);
}

// ---- Instagram muxed audio+video preferred over DASH video-only ----
{
  const dashEfg = Buffer.from(JSON.stringify({ vencode_tag: 'dash_baseline_720p' })).toString('base64');
  const progEfg = Buffer.from(JSON.stringify({ vencode_tag: 'xpv_progressive' })).toString('base64');
  const payload = { items: [{
    code: 'CmuxedFirst',
    user: { username: 'audio.user' },
    caption: { text: 'muxed caption' },
    video_versions: [
      { type: 101, url: `https://scontent.cdninstagram.com/dash.mp4?efg=${dashEfg}`, width: 1080, height: 1920 },
      { type: 102, url: `https://scontent.cdninstagram.com/muxed.mp4?efg=${progEfg}`, width: 720, height: 1280 }
    ]
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.instagram.com', pathname: '/reels/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.instagram.com/api/v1/clips/home/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: muxed audio+video preferred over higher-res video-only',
    v?.url.includes('muxed.mp4') && v.author === 'audio.user' && v.desc === 'muxed caption');
}

{
  const payload = { items: [{
    pk: '999',
    code: 'CownerMeta',
    owner: { username: 'owner.user' },
    caption: { text: 'owner caption' },
    video_url: 'https://scontent.cdninstagram.com/owner.mp4'
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.instagram.com', pathname: '/reels/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.instagram.com/api/v1/feed/timeline/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: owner username and caption extracted',
    v?.author === 'owner.user' && v.desc === 'owner caption' && v.id === 'CownerMeta');
}

// ---- LinkedIn nested Voyager metadata ----
{
  const payload = { elements: [{
    entityUrn: 'urn:li:activity:7300000000000000011',
    actor: { name: { text: 'Acme Studio' } },
    commentary: { text: { text: 'linkedin nested caption' } },
    videoPlayMetadata: {
      thumbnail: { url: 'https://media.licdn.com/dms/image/thumb.jpg' },
      progressiveStreams: [
        { bitRate: 800000, width: 640, height: 360, streamingLocations: [{ url: 'https://dms.licdn.com/playlist/vid/low.mp4' }] },
        { bitRate: 2400000, width: 720, height: 1280, streamingLocations: [{ url: 'https://dms.licdn.com/playlist/vid/high.mp4' }] }
      ]
    }
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.linkedin.com', pathname: '/feed/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.linkedin.com/voyager/api/feed/updates');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('linkedin: nested author/caption/thumbnail extracted',
    v?.author === 'Acme Studio' && v.desc === 'linkedin nested caption' &&
    v.cover.includes('media.licdn.com') && v.url.includes('high.mp4'));
}

// ---- Xiaohongshu image-only notes are not videos ----
{
  const payload = { data: { notes: [{
    id: '65f0a1b2c3d4e5f60718293aa',
    note_card: {
      note_id: '65f0a1b2c3d4e5f60718293aa',
      type: 'normal',
      display_title: 'image carousel',
      user: { nickname: 'img_author' },
      video: {},
      cover: { url_default: 'https://sns-img.xhscdn.com/img.jpg' }
    }
  }] } };
  const { sandbox, messages } = loadInject({
    hostname: 'www.xiaohongshu.com', pathname: '/user/profile/abc', fetchPayload: payload
  });
  await sandbox.fetch('https://edith.xiaohongshu.com/api/sns/web/v1/user_posted?user_id=abc');
  await tick();
  const videos = messages.filter((m) => m.type === 'YX_VIDEOS').flatMap((m) => m.videos || []);
  ok('xiaohongshu: image-only normal notes are not listed as videos', videos.length === 0);
}

// ---- Highest resolution wins when bitrate is similar ----
{
  const payload = { itemList: [{
    id: '7300000000000000005', desc: 'res test', author: { uniqueId: 'restest' },
    video: {
      bitrateInfo: [
        { Bitrate: 3000000, Width: 576, Height: 1024, PlayAddr: { UrlList: ['https://v16.tiktokcdn.com/576.mp4'] } },
        { Bitrate: 2800000, Width: 1080, Height: 1920, PlayAddr: { UrlList: ['https://v16.tiktokcdn.com/1080.mp4'] } }
      ]
    }
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.tiktok.com', pathname: '/explore', fetchPayload: payload
  });
  await sandbox.fetch('https://www.tiktok.com/api/explore/item_list/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('tiktok: higher resolution preferred over slightly higher bitrate',
    v?.url === 'https://v16.tiktokcdn.com/1080.mp4');
}

{
  const contentCode = fs.readFileSync(path.join(src, 'content.js'), 'utf8');
  ok('content: card button dedup checks ancestor/descendant containers',
    contentCode.includes('function hasCardButton') && contentCode.includes('function cardRoot'));
  ok('content: instagram card click matches already captured videos',
    contentCode.includes('function findCapturedVideo') &&
      contentCode.includes('findCapturedVideo(containerEl, effectiveId)'));
  ok('content: xiaohongshu profile placeholders require video heuristics',
    contentCode.includes('if (!looksVideo) return;'));
  ok('content: linkedin stays passive-first without hidden iframe',
    contentCode.includes("platform !== 'linkedin'") &&
      contentCode.includes('allowDetail: risky ? Boolean(data?.detailResolveRisky) : true'));
  const sidepanelCode = fs.readFileSync(path.join(src, 'sidepanel.js'), 'utf8');
  ok('sidepanel: tab switch clears stale status banner',
    /onActivated\.addListener\(\(\) => \{\s*setStatus\(''\);/.test(sidepanelCode));
  const contentCss = fs.readFileSync(path.join(src, 'content.css'), 'utf8');
  const sidepanelHtml = fs.readFileSync(path.join(src, 'sidepanel.html'), 'utf8');
  ok('content: floating buttons hidden by default and shown only with yx-show-floating',
    /#yx-floating\s*\{[^}]*display:\s*none;/s.test(contentCss) &&
      contentCss.includes('html.yx-show-floating #yx-floating') &&
      /html\.yx-show-floating #yx-floating\s*\{[^}]*display:\s*flex;/s.test(contentCss));
  ok('content: showFloatingButtons defaults off and toggles immediately',
    contentCode.includes("Boolean(data?.showFloatingButtons)") &&
      contentCode.includes("classList.toggle('yx-show-floating', showFloatingButtons)") &&
      contentCode.includes('changes.showFloatingButtons'));
  ok('content: GET_ACTIVE_VIDEO responds with getActiveVideo()',
    contentCode.includes("msg?.type === 'GET_ACTIVE_VIDEO'") &&
      contentCode.includes('getActiveVideo()') &&
      contentCode.includes('sendResponse({ video: video || null })'));
  ok('sidepanel: floating-button setting defaults off and is persisted',
    sidepanelHtml.includes('id="show-floating-buttons"') &&
      sidepanelHtml.includes('显示页面右下角悬浮按钮（默认关）') &&
      !/id="show-floating-buttons"[^>]*checked/.test(sidepanelHtml) &&
      sidepanelCode.includes('showFloatingButtons') &&
      sidepanelCode.includes('Boolean(data.showFloatingButtons)'));
  ok('sidepanel: download current video button uses GET_ACTIVE_VIDEO',
    sidepanelHtml.includes('id="download-current-btn"') &&
      sidepanelHtml.includes('下载当前视频') &&
      sidepanelCode.includes("type: 'GET_ACTIVE_VIDEO'") &&
      sidepanelCode.includes('暂未捕获到当前视频，请播放视频或刷新页面后重试') &&
      sidepanelCode.includes("type: 'DOWNLOAD_ONE'"));
}

// ---- Instagram efg padding, DASH segments, progressive priority ----
{
  const dashJson = JSON.stringify({ vencode_tag: 'dash_baseline_1080p' });
  const progJson = JSON.stringify({ vencode_tag: 'xpv_progressive' });
  const urlSafe = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const payload = { items: [{
    code: 'CefgPad',
    user: { username: 'efg.user' },
    caption: { text: 'efg caption' },
    video_url: 'https://scontent.cdninstagram.com/progressive.mp4',
    video_versions: [
      { type: 101, url: `https://scontent.cdninstagram.com/dash1080.mp4?efg=${urlSafe(dashJson)}`, width: 1080, height: 1920 },
      { type: 102, url: `https://scontent.cdninstagram.com/prog720.mp4?efg=${urlSafe(progJson)}`, width: 720, height: 1280 },
      { type: 103, url: 'https://scontent.cdninstagram.com/seg.mp4?bytestart=0&byteend=1200', width: 720, height: 1280 }
    ]
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.instagram.com', pathname: '/reels/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.instagram.com/api/v1/clips/home/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: url-safe unpadded efg progressive beats dash and ranged segments',
    v?.url.includes('prog720.mp4') &&
    !(v.urls || []).some((u) => u.includes('bytestart') || u.includes('dash1080')));
}

{
  const payload = { items: [{
    code: 'CprofileAuthor',
    caption: { text: 'profile caption only' },
    video_url: 'https://scontent.cdninstagram.com/profile.mp4'
  }] };
  const { sandbox, messages } = loadInject({
    hostname: 'www.instagram.com', pathname: '/the_longboard_camp/', fetchPayload: payload
  });
  await sandbox.fetch('https://www.instagram.com/api/v1/feed/user/123/');
  await tick();
  const v = messages.find((m) => m.type === 'YX_VIDEOS')?.videos?.[0];
  ok('instagram: creator profile path username used instead of instagram_author',
    v?.author === 'the_longboard_camp' && v.desc === 'profile caption only');
}

{
  const listeners = {};
  const chrome = {
    runtime: { id: 't', onMessage: { addListener(fn) { listeners.message = fn; } }, sendMessage: async () => {} },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener() {} },
      onChanged: { addListener() {}, removeListener() {} },
      search: async () => [{ state: 'complete' }],
      download: async () => 1
    },
    storage: {
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
      session: { get: async () => ({}), set: async () => {} }
    },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController,
    fetch: async (url) => ({ ok: true, url, headers: { get: () => 'video/mp4' } })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);
  ok('background: ranged Instagram DASH segments rejected',
    vm.runInContext("isAllowedMediaUrl('https://scontent.cdninstagram.com/seg.mp4?bytestart=0&byteend=99')", sandbox) === false);
}

{
  const contentCode = fs.readFileSync(path.join(src, 'content.js'), 'utf8');
  ok('content: linkedin passive capture reads data-sources and post containers',
    contentCode.includes('function parseLinkedInSources') &&
      contentCode.includes('[data-sources]') &&
      contentCode.includes('feed-shared-update-v2') &&
      contentCode.includes('if (!urls.length) continue;'));
  ok('content: linkedin metadata ignores avatars/banners and uses post-scoped poster',
    contentCode.includes('function linkedInPoster') &&
      contentCode.includes('avatar|profile-photo|presence|ghost|company-logo|banner') &&
      contentCode.includes('span[aria-hidden="true"]'));
  ok('content: instagram article matching uses reel/p links poster author caption',
    contentCode.includes('function instagramArticleMeta') &&
      contentCode.includes('reels|reel|p|tv'));
  ok('content: linkedin 2026 card/poster/author/caption selectors present',
    contentCode.includes('[componentkey^="update-card-"]') &&
      contentCode.includes('picture.vjs-poster img') &&
      contentCode.includes('[data-testid="expandable-text-box"]') &&
      contentCode.includes('a[href*="/company/"]') &&
      contentCode.includes('function enrichLinkedInVideo'));
  const injectCodeNow = fs.readFileSync(path.join(src, 'inject.js'), 'utf8');
  ok('inject: linkedin passive fiber/videojs/resource scan present',
    injectCodeNow.includes('function scanLinkedInPlayers') &&
      injectCodeNow.includes('YX_LINKEDIN_SCAN') &&
      injectCodeNow.includes("performance.getEntriesByType") &&
      injectCodeNow.includes('/sdui'));
  ok('inject: linkedin player scan reads card author/desc/cover instead of placeholders',
    injectCodeNow.includes('function readLinkedInCardMeta') &&
      injectCodeNow.includes('fillLinkedInCardMeta(hit, el)') &&
      injectCodeNow.includes("node.closest?.('div.video-js, [data-vjs-player]') || node"));
}

function linkedInSelectorMatch(el, selector) {
  return String(selector || '').split(',').some((part) => {
    const sel = part.trim();
    if (!sel || !el) return false;
    if (sel === 'article') return el.tagName === 'ARTICLE';
    if (sel === 'video') return el.tagName === 'VIDEO';
    if (sel === 'div.video-js') return el.tagName === 'DIV' && el.classList.contains('video-js');
    if (sel === 'video.vjs-tech') return el.tagName === 'VIDEO' && el.classList.contains('vjs-tech');
    if (sel === '[data-vjs-player]') return el.hasAttribute('data-vjs-player');
    if (sel === '[componentkey^="update-card-"]') return String(el.getAttribute('componentkey') || '').startsWith('update-card-');
    if (sel === '.feed-shared-update-v2') return el.classList.contains('feed-shared-update-v2');
    if (sel === '[data-urn*="activity"]') return String(el.getAttribute('data-urn') || '').includes('activity');
    if (sel === '[data-id*="urn:li:activity"]') return String(el.getAttribute('data-id') || '').includes('urn:li:activity');
    if (sel === 'picture.vjs-poster img') return el.tagName === 'IMG' && el.parentElement?.tagName === 'PICTURE' && el.parentElement.classList.contains('vjs-poster');
    if (sel === '.vjs-poster img') return el.tagName === 'IMG' && el.parentElement?.classList?.contains('vjs-poster');
    if (sel === 'a[href*="/company/"]') return el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/company/');
    if (sel === 'a[href*="/in/"]') return el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/in/');
    if (sel === '.update-components-actor__title') return el.classList.contains('update-components-actor__title');
    if (sel === '.feed-shared-actor__name') return el.classList.contains('feed-shared-actor__name');
    if (sel === '[data-testid="expandable-text-box"]') return el.getAttribute('data-testid') === 'expandable-text-box';
    if (sel === '[id^="translatable-commentary-"]') return String(el.getAttribute('id') || '').startsWith('translatable-commentary-');
    if (sel === '.update-components-text') return el.classList.contains('update-components-text');
    if (sel === '.feed-shared-update-v2__description') return el.classList.contains('feed-shared-update-v2__description');
    if (sel === 'a[href*="/feed/update/urn:li:activity:"]') {
      return el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/feed/update/urn:li:activity:');
    }
    return false;
  });
}

function makeLinkedInEl(tag, { className = '', attrs = {}, text = '', src = '', poster = '', children = [] } = {}) {
  const classList = {
    contains(name) { return className.split(/\s+/).filter(Boolean).includes(name); }
  };
  const el = {
    tagName: String(tag).toUpperCase(),
    className,
    classList,
    textContent: text,
    src,
    currentSrc: src,
    poster,
    parentElement: null,
    parentNode: null,
    children: [],
    player: null,
    attributes: attrs,
    getAttribute(name) {
      if (name === 'src') return src || attrs.src || null;
      if (name === 'poster') return poster || attrs.poster || null;
      if (name === 'href') return attrs.href || null;
      if (name === 'id') return attrs.id || null;
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
    hasAttribute(name) { return this.getAttribute(name) != null; },
    closest(selector) {
      let node = this;
      while (node) {
        if (linkedInSelectorMatch(node, selector)) return node;
        node = node.parentElement;
      }
      return null;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const found = [];
      const walk = (node) => {
        for (const child of node.children || []) {
          if (linkedInSelectorMatch(child, selector)) found.push(child);
          walk(child);
        }
      };
      walk(this);
      return found;
    }
  };
  for (const child of children) {
    child.parentElement = el;
    child.parentNode = el;
    el.children.push(child);
    if (!el.textContent && child.textContent) el.textContent = child.textContent;
  }
  if (attrs.href) el.href = attrs.href;
  return el;
}

function makeLinkedInFeedDocument({ withPlayerSources = true, resourceUrl = '' } = {}) {
  const poster = makeLinkedInEl('img', {
    src: 'https://media.licdn.com/dms/image/poster.jpg'
  });
  const picture = makeLinkedInEl('picture', { className: 'vjs-poster', children: [poster] });
  const video = makeLinkedInEl('video', {
    className: 'vjs-tech',
    poster: 'https://media.licdn.com/dms/image/poster.jpg'
  });
  const player = makeLinkedInEl('div', {
    className: 'video-js',
    children: [picture, video]
  });
  if (withPlayerSources) {
    player.player = {
      currentSources: () => [{ src: 'https://dms.licdn.com/playlist/vid/card.mp4?e=9' }]
    };
  }
  const author = makeLinkedInEl('a', {
    attrs: { href: 'https://www.linkedin.com/company/acme-studio/' },
    text: '  Acme   Studio  '
  });
  const caption = makeLinkedInEl('div', {
    attrs: { 'data-testid': 'expandable-text-box' },
    text: 'LinkedIn card caption … 更多'
  });
  const activity = makeLinkedInEl('a', {
    attrs: { href: 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000088/' },
    text: 'timestamp'
  });
  const card = makeLinkedInEl('div', {
    attrs: { componentkey: 'update-card-88' },
    children: [author, caption, activity, player]
  });
  const root = makeLinkedInEl('div', { children: [card] });
  const document = {
    readyState: 'complete',
    title: 'linkedin-feed',
    getElementById: () => null,
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector),
    addEventListener() {}
  };
  const performance = {
    getEntriesByType: () => resourceUrl ? [{ name: resourceUrl }] : []
  };
  return { document, performance, player, video };
}

// ---- LinkedIn 2026 card metadata from scanLinkedInPlayers ----
{
  const { document, performance } = makeLinkedInFeedDocument();
  const { messages } = loadInject({
    hostname: 'www.linkedin.com',
    pathname: '/feed/',
    document,
    performance
  });
  await new Promise((r) => setTimeout(r, 600));
  const videos = messages.filter((m) => m.type === 'YX_VIDEOS').flatMap((m) => m.videos || []);
  const v = videos.find((item) => item.url?.includes('card.mp4'));
  ok('linkedin: scanLinkedInPlayers fills real author/desc/cover from card DOM',
    v?.author === 'Acme Studio' &&
      v.desc === 'LinkedIn card caption' &&
      v.cover === 'https://media.licdn.com/dms/image/poster.jpg' &&
      v.author !== 'linkedin_author');
  ok('linkedin: video-js player and inner vjs-tech are deduped to one capture',
    videos.filter((item) => item.url?.includes('card.mp4')).length === 1);
  ok('linkedin: activity id comes from the enclosing update card',
    v?.id === '7300000000000000088');
}

{
  const { document, performance, player } = makeLinkedInFeedDocument({ withPlayerSources: false });
  player['__reactFiber$test'] = {
    memoizedProps: {
      entityUrn: 'urn:li:activity:7300000000000000088',
      videoPlayMetadata: {
        progressiveStreams: [
          { bitRate: 1200000, streamingLocations: [{ url: 'https://dms.licdn.com/playlist/vid/fiber.mp4?e=4' }] }
        ]
      }
    },
    return: null
  };
  const { messages } = loadInject({
    hostname: 'www.linkedin.com',
    pathname: '/feed/',
    document,
    performance
  });
  await new Promise((r) => setTimeout(r, 600));
  const v = messages.filter((m) => m.type === 'YX_VIDEOS').flatMap((m) => m.videos || [])
    .find((item) => item.url?.includes('fiber.mp4'));
  ok('linkedin: react fiber hits fill missing author/desc/cover from card DOM',
    v?.author === 'Acme Studio' &&
      v.desc === 'LinkedIn card caption' &&
      v.cover === 'https://media.licdn.com/dms/image/poster.jpg' &&
      v.author !== 'linkedin_author');
}

{
  const { document, performance } = makeLinkedInFeedDocument({
    withPlayerSources: false,
    resourceUrl: 'https://dms.licdn.com/playlist/vid/resource.mp4?e=3'
  });
  const { messages } = loadInject({
    hostname: 'www.linkedin.com',
    pathname: '/feed/',
    document,
    performance
  });
  await new Promise((r) => setTimeout(r, 600));
  const v = messages.filter((m) => m.type === 'YX_VIDEOS').flatMap((m) => m.videos || [])
    .find((item) => item.url?.includes('resource.mp4'));
  ok('linkedin: resource fallback also fills author/desc/cover from card DOM',
    v?.author === 'Acme Studio' &&
      v.desc === 'LinkedIn card caption' &&
      v.cover === 'https://media.licdn.com/dms/image/poster.jpg');
}

// ---- Manifest / package sanity ----
{
  const manifest = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
  ok('manifest: MV3 + version', manifest.manifest_version === 3 && manifest.version === '2.2.1');
  ok('manifest: no all_urls', !JSON.stringify(manifest).includes('<all_urls>'));
  ok('manifest: no activeTab', !manifest.permissions.includes('activeTab'));
  const hosts = manifest.host_permissions.join('\n');
  ok('manifest: tiktokcdn-eu host permission', hosts.includes('tiktokcdn-eu.com'));
  ok('manifest: snssdk and toutiaocdn host permissions',
    hosts.includes('snssdk.com') && hosts.includes('toutiaocdn.com'));
  ok('manifest: fbcdn host permission', hosts.includes('fbcdn.net'));
  ok('manifest: rednote host permissions',
    hosts.includes('https://*.rednote.com/*') && hosts.includes('https://rednote.com/*') &&
    hosts.includes('rednotecdn.com'));
  ok('manifest: rednote content script matches',
    manifest.content_scripts.every((cs) =>
      cs.matches.includes('https://*.rednote.com/*') && cs.matches.includes('https://rednote.com/*')));
  ok('manifest: apex platform hosts covered',
    ['https://douyin.com/*', 'https://tiktok.com/*', 'https://xiaohongshu.com/*',
      'https://rednote.com/*', 'https://instagram.com/*', 'https://linkedin.com/*']
      .every((h) => manifest.host_permissions.includes(h) &&
        manifest.content_scripts.every((cs) => cs.matches.includes(h))));
  const files = [
    'background.js', 'inject.js', 'content.js', 'content.css',
    'sidepanel.html', 'sidepanel.js', 'sidepanel.css', 'rules.json',
    'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png',
    '_locales/zh_CN/messages.json', '_locales/en/messages.json'
  ];
  ok('package: all files present', files.every((f) => fs.existsSync(path.join(src, f))));
  const rules = JSON.parse(fs.readFileSync(path.join(src, 'rules.json'), 'utf8'));
  ok('rules: unique ids', new Set(rules.map((r) => r.id)).size === rules.length);
  ok('rules: xiaohongshu referer present',
    rules.some((r) => r.condition.urlFilter === 'xhscdn.com' &&
      r.action.requestHeaders[0].value === 'https://www.xiaohongshu.com/'));
  ok('rules: tiktok eu / douyin extra cdn / fbcdn referer present',
    ['tiktokcdn-eu.com', 'snssdk.com', 'toutiaocdn.com', 'fbcdn.net']
      .every((filter) => rules.some((r) => r.condition.urlFilter === filter)));
  ok('rules: rednote referer present',
    rules.some((r) => r.condition.urlFilter === 'rednotecdn.com' &&
      r.action.requestHeaders[0].value === 'https://www.rednote.com/') &&
    rules.some((r) => r.condition.urlFilter === 'xhscdn.com' &&
      Array.isArray(r.condition.initiatorDomains) &&
      r.condition.initiatorDomains.includes('rednote.com') &&
      r.action.requestHeaders[0].value === 'https://www.rednote.com/'));
  const allCode = ['inject.js', 'content.js', 'background.js', 'sidepanel.js']
    .map((f) => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
  ok('code: no eval / remote script', !/\beval\s*\(|new Function/.test(allCode));
  ok('code: no api key / backend', !/api\.tikhub|socialdata|api[_-]?key/i.test(allCode));
  const bg = fs.readFileSync(path.join(src, 'background.js'), 'utf8');
  ok('background: instagram.com whitelist restored',
    /'cdninstagram.com', 'fbcdn.net', 'instagram.com'/.test(bg));
}

// ---- probeUrl rejects HTML error pages; downloadVideo erases failed candidates ----
{
  const listeners = {};
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(fn) { listeners.message = fn; } },
      sendMessage: async () => {}
    },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener() {} },
      onChanged: { addListener() {}, removeListener() {} },
      search: async () => [{ state: 'complete' }],
      download: async () => 1,
      erase: async () => []
    },
    storage: {
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
      session: { get: async () => ({}), set: async () => {} }
    },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController,
    fetch: async (url) => ({
      ok: true,
      url,
      headers: { get: (name) => String(name).toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : '' }
    })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);
  const probed = await vm.runInContext(
    "probeUrl('https://v3-dy.douyinvod.com/expired.mp4')",
    sandbox
  );
  ok('background: probeUrl rejects text/html responses as http-error', probed === 'http-error');
}

{
  const listeners = {};
  const downloads = [];
  const erased = [];
  let nextId = 1;
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(fn) { listeners.message = fn; } },
      sendMessage: async () => {}
    },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener() {} },
      onChanged: { addListener() {}, removeListener() {} },
      search: async ({ id }) => [{ id, state: id === 1 ? 'interrupted' : 'complete' }],
      download: async (opts) => { downloads.push(opts); return nextId++; },
      erase: async (query) => { erased.push(query); return [query.id]; }
    },
    storage: {
      local: {
        get: async () => ({ downloadDir: '影匣/{platform}/{author}', saveAs: false, coverWithVideo: false, captionWithVideo: false }),
        set: async () => {},
        remove: async () => {}
      },
      session: { get: async () => ({}), set: async () => {} }
    },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController,
    fetch: async (url) => ({ ok: true, url, headers: { get: () => 'video/mp4' } })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);
  const call = (msg, from) => new Promise((resolve) => listeners.message(msg, from, resolve));
  const result = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '7300000000000000001',
      platform: 'douyin',
      author: '山东鋆珩玻璃',
      url: 'https://v3-dy.douyinvod.com/expired.mp4',
      urls: [
        'https://v3-dy.douyinvod.com/expired.mp4',
        'https://v3-dy.douyinvod.com/working.mp4'
      ]
    }
  }, { tab: { id: 9, url: 'https://www.douyin.com/video/7300000000000000001' } });
  ok('background: downloadVideo retries the next candidate after an interrupted HTML/CDN failure',
    result.ok === true && downloads.length === 2 &&
      downloads[1].url === 'https://v3-dy.douyinvod.com/working.mp4');
  ok('background: downloadVideo erases the interrupted candidate from Chrome history',
    erased.some((query) => query.id === 1) && erased.every((query) => query.id === 1));
}

// ---- Caption filename, UTF-8 BOM/base64, and canonical permalinks ----
{
  const listeners = {};
  const downloads = [];
  let suggested = null;
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(fn) { listeners.message = fn; } },
      sendMessage: async () => {}
    },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    downloads: {
      onDeterminingFilename: { addListener(fn) { listeners.filename = fn; } },
      onChanged: { addListener() {}, removeListener() {} },
      search: async () => [{ state: 'complete' }],
      download: async (opts) => {
        downloads.push(opts);
        const id = downloads.length;
        listeners.filename?.(
          { id, url: opts.url, finalUrl: opts.url, byExtensionId: 'test-extension' },
          (result) => { suggested = result; }
        );
        return id;
      }
    },
    storage: {
      local: {
        get: async () => ({
          downloadDir: '影匣/{platform}/{author}', saveAs: false,
          coverWithVideo: false, captionWithVideo: true
        }),
        set: async () => {},
        remove: async () => {}
      },
      session: { get: async () => ({}), set: async () => {} }
    },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } }
  };
  const sandbox = {
    console, setTimeout, clearTimeout, URL, chrome, AbortController, TextEncoder, btoa, atob,
    fetch: async (url) => ({ ok: true, url, headers: { get: () => 'video/mp4' } })
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(backgroundCode, sandbox);
  const call = (msg, from) => new Promise((resolve) => listeners.message(msg, from, resolve));

  ok('background: canonicalVideoUrl rebuilds Douyin feed URLs into /video/<id>',
    vm.runInContext(
      "canonicalVideoUrl({ platform: 'douyin', id: '7701634197521417142', pageUrl: 'https://www.douyin.com/jingxuan' })",
      sandbox
    ) === 'https://www.douyin.com/video/7701634197521417142');
  ok('background: canonicalVideoUrl keeps specific permalinks intact',
    vm.runInContext(
      "canonicalVideoUrl({ platform: 'douyin', id: '7701634197521417142', pageUrl: 'https://www.douyin.com/video/7701634197521417142' })",
      sandbox
    ) === 'https://www.douyin.com/video/7701634197521417142' &&
    vm.runInContext(
      "canonicalVideoUrl({ platform: 'xiaohongshu', id: '65a1b2c3d4e5f60718293a4b', pageUrl: 'https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b' })",
      sandbox
    ) === 'https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b');

  const result = await call({
    type: 'DOWNLOAD_ONE',
    video: {
      id: '7701634197521417142',
      platform: 'douyin',
      author: '@我是涛',
      desc: '中文文案 caption 测试',
      url: 'https://v3-dy.douyinvod.com/working.mp4',
      urls: ['https://v3-dy.douyinvod.com/working.mp4'],
      pageUrl: 'https://www.douyin.com/jingxuan'
    }
  }, { tab: { id: 11, url: 'https://www.douyin.com/jingxuan' } });
  await tick();
  const videoDl = downloads.find((d) => d.filename.endsWith('.mp4'));
  const captionDl = downloads.find((d) => d.filename.endsWith('.txt'));
  const captionText = captionDl?.url?.includes(';base64,')
    ? Buffer.from(captionDl.url.split(';base64,')[1], 'base64').toString('utf8')
    : '';
  ok('background: downloadCaption keeps the video stem for the .txt filename',
    result.ok === true && videoDl && captionDl &&
      captionDl.filename === videoDl.filename.replace(/\.mp4$/, '.txt'));
  ok('background: downloadCaption registers the .txt name for onDeterminingFilename',
    suggested?.filename === captionDl?.filename);
  ok('background: downloadCaption uses base64 UTF-8 with BOM',
    captionDl?.url.startsWith('data:text/plain;charset=utf-8;base64,') &&
      captionText.charCodeAt(0) === 0xFEFF &&
      captionText.includes('中文文案 caption 测试') &&
      captionText.includes('https://www.douyin.com/video/7701634197521417142') &&
      !captionText.includes('https://www.douyin.com/jingxuan'));
}

console.log(`\n${passed} tests passed`);
