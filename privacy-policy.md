# 影匣 YingXia 隐私政策 / Privacy Policy

生效日期 / Effective date: 2026-12-29

联系方式 / Contact: https://github.com/nolanfound/video-downloader-extension/issues

源代码 / Source code: https://github.com/nolanfound/video-downloader-extension

---

## 中文

### 概述

影匣（YingXia）是一款免费、开源的 Chrome 扩展，用于在抖音、TikTok、小红书、X、Instagram、Facebook、LinkedIn网页版保存用户自己拥有权利或已获授权保存的视频。它完全在用户浏览器本地运行：没有账号、没有后端服务器、没有追踪或分析工具，也不内置任何 API key。开发者不收集、不接收、不出售任何用户数据。

### 处理的数据

为实现下载功能，影匣会在本地处理以下“网站内容”类数据：当前页面中视频的标题/描述、作者昵称、封面图片地址和视频直链。这些数据来自页面自身已经加载的内容（页面接口响应与初始状态）。

- 处理地点：仅在你的浏览器本地。捕获的视频列表暂存在当前标签页的会话缓存（session storage）中，关闭浏览器或标签页后即清除。
- 下载已下载记录（平台与视频 ID，仅用于标记和跳过重复下载，可在设置中一键清除）与设置（自定义子目录、是否弹出另存为）保存在浏览器本地存储（local storage）中，仅供扩展自身读取。
- 上述数据不会上传到开发者或任何第三方服务器，不会出售，不会用于广告、画像或任何与下载功能无关的用途。

下载视频文件本身时，浏览器会直接向对应平台的 CDN 请求文件，这是完成下载所必需的网络请求，请求发往平台自己的服务器，不经过开发者。

### 权限说明

- `downloads`：把你选择的视频保存为本地文件。
- `sidePanel`：显示侧边栏视频列表，用于预览和批量下载。
- `storage`：保存你的下载设置，以及当前标签页捕获列表的会话缓存。
- `declarativeNetRequestWithHostAccess`：仅为三平台 CDN 的请求设置 Referer 请求头；不设置该请求头时 CDN 会拒绝下载。除此之外不修改、不拦截任何请求。
- `host_permissions`：仅限抖音、TikTok、小红书、X、Instagram、Facebook、LinkedIn 七个平台及其 CDN 域名（包括 douyinvod、douyincdn、douyinpic、byteimg、bytevcloudapi、zjcdn、toutiaovod、tiktokv、tiktokcdn、tiktokcdn-us、muscdn、byteoversea、ibytedtos、xhscdn、twimg、cdninstagram、fbcdn、licdn 等），用于在这些页面上显示下载按钮、读取页面已加载的视频信息，并向 CDN 下载文件。影匣不会访问其他网站。

### 不做的事

- 不绕过付费墙、登录墙或 DRM 保护；需要登录的内容须由你先在网站上正常登录。
- 不支持 YouTube。
- 不收集账号、密码、Cookie 内容、浏览历史、位置或设备标识；不读取你保存的视频文件内容。

### 你的权利与控制

由于所有数据只存在你的浏览器里，你可以随时完全控制它：

- 在扩展侧边栏清空当前列表，或关闭标签页，即清除捕获列表缓存。
- 在 Chrome 的扩展管理页移除影匣，即删除其本地设置与全部本地数据。
- 如对本政策有疑问，可通过上方联系方式联系开发者。

### 政策变更

如本政策有变更，更新版本会发布在本页面并修改生效日期。重大变更（如开始收集任何数据）会在商店更新说明中明示；在你继续使用前请留意。

### 非官方声明

影匣是独立开发的工具，与抖音、TikTok、小红书、X、Instagram、Facebook、LinkedIn及其母公司无关联，也未获其背书。平台名称仅用于说明兼容性。请仅保存你自己拥有权利或已获授权保存的内容。

---

## English

### Overview

YingXia is a free, open-source Chrome extension for saving videos you own or have permission to save from the web versions of Douyin, TikTok, Xiaohongshu, X, Instagram, Facebook, LinkedIn, X, Instagram, Facebook and LinkedIn. It runs entirely inside your browser: no account, no backend server, no tracking or analytics, and no built-in API keys. The developer does not collect, receive, or sell any user data.

### Data handled

To provide the download feature, YingXia processes the following "website content" locally: the title/description, author nickname, cover image URL and direct video link of videos on the current page. This data comes from content the page itself has already loaded (the page's own API responses and initial state).

- Where it is processed: only in your browser. The captured video list is kept in the current tab's session storage and is cleared when the tab or browser closes.
- Download settings (custom subfolder, save-as prompt) are kept in the browser's local storage and read only by the extension itself.
- This data is never uploaded to the developer or any third-party server, never sold, and never used for advertising, profiling, or any purpose unrelated to downloading.

When a video file is downloaded, your browser requests it directly from the platform's own CDN. This request goes to the platform's servers and is necessary to complete the download; it does not pass through the developer.

### Permissions

- `downloads`: saves the videos you choose as local files.
- `sidePanel`: shows the side-panel video list for preview and batch download.
- `storage`: stores your download settings and the current tab's captured-list session cache.
- `declarativeNetRequestWithHostAccess`: sets the Referer header only on requests to the Douyin/TikTok/Xiaohongshu CDNs; without it, the CDNs refuse the download. No other requests are modified or intercepted.
- `host_permissions`: limited to Douyin, TikTok, Xiaohongshu, X, Instagram, Facebook, LinkedIn, X, Instagram, Facebook and LinkedIn and their CDN domains (including douyinvod, douyincdn, douyinpic, byteimg, bytevcloudapi, zjcdn, toutiaovod, tiktokv, tiktokcdn, tiktokcdn-us, muscdn, byteoversea, ibytedtos, xhscdn, twimg, cdninstagram, fbcdn, licdn, etc.), used to show download buttons on those pages, read video information the page has loaded, and download files from the CDNs. YingXia does not access any other websites.

### What YingXia does not do

- It does not bypass paywalls, login restrictions or DRM. Content that requires sign-in must be accessed by signing in on the site yourself first.
- It does not support YouTube.
- It does not collect accounts, passwords, cookie contents, browsing history, location or device identifiers, and does not read the contents of your saved video files.

### Your rights and control

Because all data stays in your browser, you control it completely:

- Clear the list in the side panel or close the tab to remove the captured-list cache.
- Remove YingXia from Chrome's extensions page to delete its local settings and all local data.
- Questions about this policy: contact the developer at the address above.

### Changes to this policy

If this policy changes, the updated version will be published on this page with a new effective date. Material changes (such as starting to collect any data) will be called out in the store update notes; please review them before continuing to use the extension.

### Disclaimer

YingXia is an independent tool and is not affiliated with or endorsed by Douyin, TikTok, Xiaohongshu, X, Instagram, Facebook, LinkedIn or their parent companies. Platform names are used only to describe compatibility. Only save content you own or have permission to save.
