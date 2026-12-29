# 平台路线图 / Platform roadmap

目标：做一个尽量支持更多平台的视频下载工具，同时保持小而快。
Goal: support as many video platforms as practical while staying small.

## 架构原则 / Architecture

- 核心共用：侧边栏列表、批量下载、文件命名、下载设置。
- 每平台一个适配器：识别页面数据、卡片按钮位置、CDN 域名、Referer 规则。
  适配器只在对应域名运行，不影响其他网站。
- 零第三方依赖。当前整个扩展约 112KB；新平台适配器通常增加 3–8KB。
- 只申请必需域名权限，不使用 `<all_urls>`。
- 每个平台必须有解析测试样本（`tests/run.mjs`）才发布。
- 纯本地解析，不内置任何付费 API key，不设后端。

## 版本 / Versions

- v1.1.0：抖音 + TikTok（初始版）
- v2.0.0：抖音 + TikTok + 小红书；改名「影匣」；权限收窄；下载地址白名单校验
- v2.1（未发布）：详情页自动补直链 + 防风控节奏；新增 X + Instagram + Facebook + LinkedIn
  - X：GraphQL `video_info.variants` 里最高码率 MP4，CDN 为 video.twimg.com，避开 m3u8 分片
  - Instagram：Reels / 帖子视频，`video_versions` 最大尺寸，CDN 为 cdninstagram / fbcdn；详情页可能撞登录墙，失败时降级提示
  - Facebook：`playable_url` / `browser_native_hd_url` 等可直接保存的 MP4；DASH 音视频分轨不处理，无渐进式 MP4 时跳过
  - LinkedIn：`progressiveStreams` 的 dms.licdn.com MP4；无 activity id 时用直链路径哈希作 id，稳定性有限
  - 四个新平台都需要在登录态下实测后才发布（当前仅合成样本测试通过）
- 之后候选：Bilibili、快手、微博、Pinterest、Reddit（按用户需求排序）

## 明确不做 / Out of scope

- YouTube：Chrome Web Store 政策禁止协助下载 YouTube 视频，明确不支持、不会加入。
- 付费墙、登录墙、DRM 加密内容：不绕过。
- 长尾网站：以后考虑“用户点击时临时授权当前网站”的通用检测模式，
  不预先申请全网权限。

## Parked (2026-12-29)

- Batch image download from arbitrary websites (not the supported video
  platforms): user confirmed this is a separate-extension idea, not part of
  YingXia, because it needs broad host access. Parked for now; revisit only
  when the user asks.
