# MT Music 协作手册（给所有 AI / 开发者）

作者 hlll。自研玻璃风音乐播放器。Android、iOS、Windows 三个独立仓库、独立版本号、独立发版节奏；网页版是 Windows exe 的简略版，跟 exe 同一份代码、同一版本号，由 Windows 仓库部署。
线上网页：https://mtzoey.xyz （Vercel 项目 mt-zoey 连接 ggl3322/MT-MUSIC-Windows，推该仓 main 自动部署；灵动岛等桌面专属功能在网页自动隐藏）
本手册在三个仓库中保持同一份内容。旧统一仓库 ggl3322/MT-MUSIC 已于 2026-12-25 删除，不要再往那里推任何东西。

## 本地三个文件夹 ↔ GitHub 三个仓库（一一对应，不要再合并成一份本地代码）

| 本地文件夹 | 对应仓库 | 管什么 |
| --- | --- | --- |
| `J:\MTMUSIC\MT-MUSIC-Android` | `ggl3322/MT-MUSIC-Android` | Android apk |
| `J:\MTMUSIC\MT-MUSIC-iOS` | `ggl3322/MT-MUSIC-iOS` | iOS 未签名 ipa |
| `J:\MTMUSIC\MT-MUSIC-Windows` | `ggl3322/MT-MUSIC-Windows` | Windows exe + 网页版 mtzoey.xyz（Vercel 从本仓部署） |

### 改哪端，进哪个文件夹

- 改网页版 → 进 `J:\MTMUSIC\MT-MUSIC-Windows`，核对并推 `ggl3322/MT-MUSIC-Windows`（网页与 exe 同一份 public/index.html；桌面专属功能用 Tauri/平台门控在网页隐藏，不要给网页单独维护分支）。
- 改 Android → 进 `J:\MTMUSIC\MT-MUSIC-Android`，核对并推 `ggl3322/MT-MUSIC-Android`。
- 改 iOS → 进 `J:\MTMUSIC\MT-MUSIC-iOS`，核对并推 `ggl3322/MT-MUSIC-iOS`。
- 改 Windows → 进 `J:\MTMUSIC\MT-MUSIC-Windows`，核对并推 `ggl3322/MT-MUSIC-Windows`。
- 各端代码相似但各自独立：哪端要生效就进哪个文件夹改、验证、提交、推送；三端都要改就分别进三个文件夹各自改各自推，**不要三个端文件夹互相覆盖**。
- 每个端文件夹的 `.github/workflows/` 只保留自己仓库的平台工作流；不要把别平台的工作流带进本仓库。
- 签名文件 `.signing/` 只放在 `J:\MTMUSIC\MT-MUSIC-Android`，iOS、Windows 文件夹不放。`.signing/` 里的密码文件内容不许读、不许打印、不许写进日志、汇报和聊天；`.signing/` 已在 `.gitignore`，不得提交。

## 固定流程（不要改顺序）

1. 进入与目标端对应的文件夹改代码（本地验证网页版：在 `J:\MTMUSIC\MT-MUSIC-Windows` 跑 `http://localhost:3210`，Node 在 `J:\NodeJS`）。
2. 本地验证通过后再推送。
3. **推送前必跑** `node scripts/sync-check.cjs`：只核对当前文件夹和它对应的仓库，逐文件列出差异清单，确认要推的内容没有遗漏、没有冲突。
4. 提交并推到该仓库 `main` 分支；**推送后立刻再跑一次** `node scripts/sync-check.cjs`，退出码必须是 0（完全一致）才算同步完成。检查不通过不许声称已同步/已发布，先补推或向作者报告；发现本地与仓库不一致时先报告，不许擅自覆盖任何一边的改动。
5. 推送后由该仓库自己的 GitHub Actions 构建对应平台产物；推 Windows 仓还会触发 Vercel 自动部署网页版 mtzoey.xyz。是否正式发版、发什么版本由作者决定。

## 版本号规则（陛下定的，必须遵守）

- **版本号不许自动升**：升不升、升多少由作者拍板，AI 不许自作主张改版本号或建 tag。
- 三端版本号和发版节奏彻底独立：谁改谁升，不陪跑、不同步版本号；网页版跟 Windows exe 同版本，不单独升版。
- 升某端版本时，该端五处保持一致：`public/index.html`（关于框版本 + `APP_VERSION`）、`package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`。
- 不要长期用同一版本号覆盖旧 Release 发新内容；同版本覆盖只用于修打包失败这类补救。
- 应用内更新检查已切到三个新仓库（`MT-MUSIC-Android` / `MT-MUSIC-iOS` / `MT-MUSIC-Windows`），各端只看各端新仓库，旧统一仓库标签不再使用；不要改回旧仓库。

## 背景图源与模糊（0.1.7 / 0.1.8 定版，不要改回去）

- **背景图源分治**：iOS 和 Windows 背景取 **800 像素**图源；Android 保持 **160 像素**不变，不要改回去。
- **背景模糊必须用不依赖 canvas filter 的算法**（自己实现像素级模糊/降采样），因为 iOS WebKit 不支持 canvas filter；0.1.7 就是修这个，0.1.8 已在真机验过并认可。不要再用 `ctx.filter`。
- 背景是当前歌曲封面放大模糊，随歌变化，不是固定背景；封面用原专辑封面，不要字母占位图。

## 客户端更新注意

- 检查更新走同源 `/api/update?platform=...`（Vercel `api/update.js` 与本地 `server/index.js` 双实现，改接口两边都要改），不要在 WebView 里直连 api.github.com。
- 点更新不直接 `location.href = 下载链接`（Android WebView 会跳进 GitHub 超时错误页）；走线路选择抽屉，经 `tauri-plugin-opener`（`opener:default` 权限）或网页新标签交给系统浏览器下载，线路在 `public/index.html` 的 `DL_MIRRORS`。
- `src-tauri` 必须保留：`Cargo.toml` 的 `tauri-plugin-opener = "2"`、`src/lib.rs` 的 `.plugin(tauri_plugin_opener::init())`、`capabilities/default.json` 的 `"opener:default"`；缺任一项则 App 内更新打不开浏览器。

## 签名（重要）

- Android 固定签名密钥加密存放在 `src-tauri/keystore.enc.b64`，解密密码只在 GitHub 仓库 Secret `ANDROID_KEYSTORE_PASSWORD` 里，**不要把密码写进代码、日志或聊天**。
- 构建时工作流自动解密签名，任何 AI 都不需要接触明文密钥。
- 签名不能换：换了用户就无法覆盖更新，必须卸载重装。

## 代码结构

- `public/index.html`：全部前端（单文件，原生 JS）。首页就是播放页，点封面切歌词；底部只有「首页 / 我的」；「我的」只有每日推荐 / 我喜欢的音乐 / 我的歌单 / 设置。
- `lib/netease.js`：自研网易云接口层（eapi / weapi 协议自己实现），不要引入 api-enhanced、YesPlayMusic 等他人项目代码。
- `api/*.js`：Vercel serverless 接口；`server/index.js`：本地 Node 服务器，路由与 api 保持一致。
- `src-tauri/`：Tauri v2 打包配置。
- `scripts/sync-check.cjs`：单仓同步核对脚本，三个文件夹里内容完全一致，只按所在文件夹名核对对应的仓库。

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
- Vercel Hobby 上限 12 个 Serverless Function：api/ 每多一个 .js 就是一个函数，新增前先数；超了就合并接口 + vercel.json rewrites 保持对外路径不变。
