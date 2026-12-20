# MT Music 协作手册（给所有 AI / 开发者）

作者 hlll。自研玻璃风音乐播放器，网页 + Windows exe + Android apk 三端同源。
仓库：https://github.com/ggl3322/MT-MUSIC ，线上：https://mtzoey.xyz

## 固定流程（不要改顺序）

1. **先在本地改**：本地副本在作者电脑 `J:\MT-MUSIC`，本地运行 `http://localhost:3210`（Node 在 `J:\NodeJS`，双击桌面快捷方式或 `启动MT-Music.bat`）。
2. **本地验证**：界面、播放、登录、歌单都确认没问题再往下走。
3. **推 GitHub**：推到 `main` 分支。推送后自动发生三件事：
   - Vercel 自动部署，mtzoey.xyz 网页版更新；
   - GitHub Actions `Build Android App` 打包签名 apk 并发布到 Releases；
   - GitHub Actions `Build Windows App` 打包 exe 并发布到同一个 Release。
4. **用户端更新**：apk / exe 打开时自动检查 GitHub Releases 最新版，有新版弹玻璃横幅，点更新下载覆盖安装。设置里也有「检查更新」。

## 发新版清单

改版本号要五处一起改，保持一致：
- `public/index.html`（关于框版本 + `APP_VERSION` 常量）
- `package.json`、`package-lock.json`
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`

然后推 GitHub，等两个 Actions 都成功，去 Releases 确认 apk + exe 都挂上了。

客户端更新注意事项（本次更新修复起）：
- 检查更新走同源 `/api/update`（Vercel `api/update.js` 与本地 `server/index.js` 双实现），不要在 WebView 里直连 api.github.com。
- 点更新不再用 `location.href = 下载链接`（Android WebView 会跳进 GitHub 超时错误页）；改为弹出线路选择抽屉，经 `tauri-plugin-opener`（`opener:default` 权限）或网页新标签交给系统浏览器下载，线路在 `public/index.html` 的 `DL_MIRRORS`（国内加速优先）。
- `src-tauri` 必须保留：`Cargo.toml` 的 `tauri-plugin-opener = "2"`、`src/lib.rs` 的 `.plugin(tauri_plugin_opener::init())`、`capabilities/default.json` 的 `"opener:default"`；缺任一项则 App 内更新会打不开浏览器。

注意：不要长期用同一版本号覆盖上传（--clobber）发新内容，tag 会指向旧提交、源码快照和包对不上。每次正式发版都升版本号建新 tag；同版本覆盖只用于修打包失败这类补救。

## 签名（重要）

- Android 固定签名密钥加密存放在 `src-tauri/keystore.enc.b64`，解密密码只在 GitHub 仓库 Secret `ANDROID_KEYSTORE_PASSWORD` 里，**不要把密码写进代码或聊天**。
- 构建时工作流自动解密签名，任何 AI 都不需要接触明文密钥。
- 签名不能换：换了用户就无法覆盖更新，必须卸载重装。

## 代码结构

- `public/index.html`：全部前端（单文件，原生 JS）。首页就是播放页，点封面切歌词；底部只有「首页 / 我的」；「我的」只有每日推荐 / 我喜欢的音乐 / 我的歌单 / 设置。
- `lib/netease.js`：自研网易云接口层（eapi / weapi 协议自己实现），不要引入 api-enhanced、YesPlayMusic 等他人项目代码。
- `api/*.js`：Vercel serverless 接口；`server/index.js`：本地 Node 服务器，路由与 api 保持一致，改接口两边都要改。
- `src-tauri/`：Tauri v2 打包配置，Windows 和 Android 共用。

## 设计红线（作者定的，不要自作主张改）

- 毛玻璃透明风，和图标统一；玻璃不加边缘高光，蒙高斯模糊。
- 背景是当前歌曲封面放大模糊，随歌变化，不是固定背景。
- 封面用原专辑封面，不要字母占位图。
- 播放控件不带独立颜色，颜色只来自封面透过玻璃。
- 顶栏无图标，品牌字 MT Music，副标题 By：hlll，不斜体。
- 手势：播放键右滑到与下一首重合 = 加入我喜欢的音乐；左滑到与上一首重合 = 循环切换 循环 / 随机 / 心动模式。
- 界面类改动先做预览图给作者看，点头再正式改。

## 注意

- 音源是网易云非官方接口，定位个人学习自用，推广低调，不要宣传成网易云替代品。
- 登录 cookie 只存用户浏览器 localStorage，不要提交到仓库（`.gitignore` 已排除 `server/.cookie` 和 `.signing/`）。
- 工作流文件 `.github/workflows/*.yml` 部分工具推不了（403），改的时候用 GitHub 网页编辑。

## 漏推防护（2026-12-16 陛下命令）
每次推送 GitHub 之前和之后，都必须运行 `node scripts/sync-check.cjs`：它逐文件比对本地与仓库 main 的内容校验值，漏推、推了旧版、本地落后都会逐个列出。检查不通过（退出码非 0）不许声称已同步/已发布，先补推或拉取到一致再汇报。WorkBuddy/dsh 在本地改完文件后，交接时同样先跑这个脚本确认哪些文件待推。

## exe/apk 分开发版（2026-12-16 陛下命令）
- 版本线分开：Android 与 Windows 各自独立版本号，谁有真改动谁才升，禁止陪跑升版。当前基线均为 0.1.3。
- 发布标签分开：android-v<版本号> / windows-v<版本号>；旧统一标签 v* 只作兼容，不再新建。
- 推代码只触发打包验证（产物在 Actions），不自动发版。正式发版手动触发对应 workflow，填 version 并勾选 release；构建时把该平台版本号写入 APP_VERSION。
- 更新检查按平台：前端请求 /api/update?platform=android|windows，服务端只返回该平台标签的最新版（兼容旧 v* 标签）。
- 共用界面/接口改动只发一个平台时，另一平台要等其下次发版才带上，交接时注明。
- Vercel Hobby 上限 12 个 Serverless Function：api/ 每多一个 .js 就是一个函数，新增前先数；超了就合并接口 + vercel.json rewrites 保持对外路径不变（2026-12-16 因 13 个函数部署连续失败，login 三接口已合并为 api/login.js）。

## iOS 端（未签名 IPA 侧载，2026-12-16）
- 无 Apple 开发者账号路线：GitHub Actions `Build iOS App`（`.github/workflows/build-ios.yml`，macos-15 runner）跑 `tauri ios build --no-sign`，产物是未签名 `MT-Music-<版本>-unsigned.ipa`（Actions artifact），不签名、不上架 App Store。
- 用户安装：用 Sideloadly / AltStore 等工具侧载，用自己的 Apple ID 签名（免费 ID 7 天有效，到期重签；TrollStore 设备可直接装）。首次安装需信任描述文件。
- 版本线独立：iOS 标签 `ios-v<版本号>`，更新检查 `/api/update?platform=ios` 只看 `ios-v*`；前端按 UA 识别 iOS，不再误判成 Windows。
- iOS 配置：`src-tauri/tauri.conf.json` 的 `bundle.iOS.minimumSystemVersion`（15.4，页面大量用 dvh）；`src-tauri/Info.ios.plist` 声明 `UIBackgroundModes: audio` 以支持后台/锁屏播放（真机需验证，如被挂起再补 AVAudioSession 原生配置）。
- 正式出包：手动触发 workflow，填 `version`（由作者决定）；勾选 `release` 才会创建 `ios-v版本号` Release 并挂 ipa；仅推代码时只验证打包，不发版。
