# 影匣 YingXia

抖音 / TikTok / 小红书 / X / Instagram / Facebook / LinkedIn网页版视频下载助手。免费、开源、纯本地运行。
A video saver for the web versions of Douyin, TikTok, Xiaohongshu, X, Instagram, Facebook, LinkedIn, X, Instagram, Facebook and LinkedIn. Free, open source, fully local.

[English](#english) · [中文](#中文)

---

## 中文

### 功能

- 卡片悬浮下载按钮，单个视频一键保存
- 下载当前正在播放的视频
- 侧边栏列表：封面、作者、描述、预览，全选与批量下载
- 自定义下载子目录，支持 `{author}`、`{platform}` 占位符；可开启“每次下载弹出另存为”
- 文件名自动命名为 `platform_author_日期_随机码.mp4`
- 无账号、无后端、无追踪、不内置任何 API key

### 安装

**方式一：Chrome Web Store（推荐）**

https://chromewebstore.google.com/ （上架后更新链接 / link to be added after publication）

打开上方链接，点“添加到 Chrome”即可，之后自动更新。

**方式二：加载已解压的扩展（开发者模式）**

1. 下载本仓库代码（Code → Download ZIP，或 `git clone`）。
2. 打开 Chrome，进入 `chrome://extensions/`，开启右上角“开发者模式”。
3. 点“加载已解压的扩展程序”，选择包含 `manifest.json` 的扩展目录。
4. 把影匣图标固定到工具栏，方便打开侧边栏。

### 使用

1. 打开抖音、TikTok、小红书、X、Instagram、Facebook 或 LinkedIn网页版，如网站要求则先登录自己的账号。
2. 浏览或播放视频，点卡片上的下载按钮保存单个视频，或用页面上的按钮保存当前播放的视频。
3. 点工具栏的影匣图标打开侧边栏，勾选视频后批量下载；在侧边栏设置里可改下载子目录和另存为开关。

### 原理与隐私

影匣读取页面自身已经加载的数据（页面接口响应与初始状态），提取视频直链并在本地下载。所有处理都在你的浏览器里完成：捕获列表只存在当前标签页的会话缓存，下载设置只存在本地存储；不上传、不出售任何数据，不用于广告。详见[隐私政策](privacy-policy.md)。

影匣不绕过付费墙、登录墙或 DRM，不支持 YouTube。请仅保存你自己拥有权利或已获授权保存的内容，并遵守各平台服务条款与著作权法。

### 开发

- 本地调试：按上方“加载已解压的扩展”方式加载源码目录，改完代码后在 `chrome://extensions/` 点扩展卡片上的刷新按钮，再刷新目标网页。
- 打包发布：`./scripts/package.sh`（生成可上传 Chrome Web Store 的 zip，包根目录即 `manifest.json`，不含 `_metadata/`、`.git/` 与商店材料）。

### 许可证

[MIT](LICENSE)

### 免责声明

影匣是独立开发的工具，与抖音、TikTok、小红书、X、Instagram、Facebook、LinkedIn及其母公司无关联，也未获其背书。平台名称仅用于说明兼容性。下载内容的权利归原作者与平台所有；使用者应自行确保其使用方式合法合规。视频能否保存及保存文件的清晰度取决于页面当时提供的数据，本项目不做额外保证。

---

## English

### Features

- Download button on video cards for one-click single saves
- Save the currently playing video
- Side-panel list with cover, author and description; preview, select all, batch download
- Custom download subfolder with `{author}` and `{platform}` placeholders; optional save-as prompt
- Files named automatically as `platform_author_date_random.mp4`
- No account, no backend, no tracking, no built-in API keys

### Install

**Option 1: Chrome Web Store (recommended)**

https://chromewebstore.google.com/ （上架后更新链接 / link to be added after publication）

Open the link above and click "Add to Chrome". Updates are automatic.

**Option 2: Load unpacked (developer mode)**

1. Download this repository (Code → Download ZIP, or `git clone`).
2. Open `chrome://extensions/` in Chrome and enable Developer mode (top right).
3. Click "Load unpacked" and select the extension folder containing `manifest.json`.
4. Pin the YingXia icon to the toolbar for quick side-panel access.

### Usage

1. Open the web version of Douyin, TikTok or Xiaohongshu, and sign in with your own account if the site requires it.
2. Browse or play videos. Click the download button on a card to save a single video, or use the on-page button to save the currently playing video.
3. Click the YingXia toolbar icon to open the side panel, select videos, and batch-download. Download subfolder and save-as options live in the side-panel settings.

### How it works and privacy

YingXia reads data the page itself has already loaded (the page's own API responses and initial state), extracts the direct video link, and downloads it locally. Everything happens in your browser: the captured list lives only in the current tab's session cache, and settings live only in local storage. Nothing is uploaded or sold, and nothing is used for advertising. See the [privacy policy](privacy-policy.md).

YingXia does not bypass paywalls, login restrictions or DRM, and does not support YouTube. Only save content you own or have permission to save, and follow each platform's terms of service and copyright law.

### Development

- Local debugging: load the source folder unpacked as above; after editing code, click the reload button on the extension card in `chrome://extensions/`, then refresh the target page.
- Packaging for release: `./scripts/package.sh` (produces the zip for the Chrome Web Store, with `manifest.json` at the zip root and no `_metadata/`, `.git/` or store materials).

### License

[MIT](LICENSE)

### Disclaimer

YingXia is an independent tool and is not affiliated with or endorsed by Douyin, TikTok, Xiaohongshu, X, Instagram, Facebook, LinkedIn or their parent companies. Platform names are used only to describe compatibility. Rights to downloaded content belong to the original creators and platforms; users are responsible for ensuring their use is lawful. Whether a video can be saved, and the quality of the saved file, depend on what the page provides at the time; no additional guarantee is made.
