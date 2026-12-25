<div align="center">

# MT Music

**By：hlll**

一台从零自研的玻璃音乐播放器

[![在线体验](https://img.shields.io/badge/在线体验-mtzoey.xyz-d33a4e?style=flat-square)](https://mtzoey.xyz)
[![最新版本](https://img.shields.io/github/v/release/ggl3322/MT-MUSIC-Windows?style=flat-square&color=555)](https://github.com/ggl3322/MT-MUSIC-Windows/releases/latest)
[![下载](https://img.shields.io/github/downloads/ggl3322/MT-MUSIC-Windows/total?style=flat-square&color=555)](https://github.com/ggl3322/MT-MUSIC-Windows/releases)
[![Windows](https://img.shields.io/badge/Windows-1.5_MB-0078d4?style=flat-square)](https://github.com/ggl3322/MT-MUSIC-Windows/releases/latest)
[![Android](https://img.shields.io/badge/Android-6_MB-3ddc84?style=flat-square)](https://github.com/ggl3322/MT-MUSIC-Windows/releases/latest)

</div>

MT Music 不依赖任何现成播放器项目：界面、播放队列、歌词同步、登录与歌单同步、与音源服务器通信的接口层，全部自己写。它只做一件事——把听歌这件事做干净。

打开就是上次退出时的最后一首歌。没有信息流，没有推荐位，没有多余的按钮。一张封面，一条进度，一排播放键，背景是封面本身的色彩透过毛玻璃漫开的样子。

## 为什么是 MT Music

- **极小**：Windows 版安装包约 1.5 MB，Android 版约 6 MB，Tauri 原生壳，不是 Electron 套娃
- **极简**：首页即播放页，底部只有「首页 / 我的」，菜单只有三行
- **玻璃**：全界面毛玻璃，背景随当前封面模糊变色，控件无独立颜色，色彩只来自封面
- **手势**：按住播放键右滑到与下一首重合，加入我喜欢的音乐；左滑切换循环 / 随机 / 心动模式，像转动 iPod 的滚轮一样顺手
- **心动模式**：接入网易云智能推荐，听完一首自动续上对味的下一首
- **自动更新**：新版本发布后，App 打开自动提示（可点 × 或划走）；点更新可选国内加速线路，交给系统浏览器下载安装，登录态不丢

## 下载

三端独立仓库、独立发版，版本号各自走：

- **Windows 版（exe）**：到 [MT-MUSIC-Windows Releases](https://github.com/ggl3322/MT-MUSIC-Windows/releases/latest)
  下载 setup.exe 运行安装。未做代码签名，首次运行 Windows
  可能弹出 SmartScreen 提示，点「更多信息 → 仍要运行」即可。
- **Android 版（apk）**：到 [MT-MUSIC-Android Releases](https://github.com/ggl3322/MT-MUSIC-Android/releases/latest)
  下载 apk 直接安装。固定签名可覆盖更新；系统提示未知来源时允许安装即可。
- **iOS 版（未签名 ipa）**：到 [MT-MUSIC-iOS Releases](https://github.com/ggl3322/MT-MUSIC-iOS/releases/latest)
  下载 ipa，用自签工具安装。
- **网页版**：https://mtzoey.xyz ，是 Windows 版的简略版，跟 exe 同版本，手机电脑浏览器直接用，可加到主屏幕。

安装包都由各仓库的 GitHub Actions 自动构建发布。

## 功能一览

- 首页即播放页：记住上次的歌曲与进度，点封面切换歌词页，歌词逐行高亮自动滚动
- 毛玻璃界面：封面模糊背景随歌变化，无边缘高光；桌面端封面左歌词右沉浸布局，手机横屏同样适配
- 播放键滑动手势：右滑加喜欢，左滑切循环 / 随机 / 心动，滑到重合震动确认，松手前滑回取消
- 扫码登录：同步我喜欢的音乐与全部歌单，歌单内加歌、搜索分页、热搜榜
- 每日推荐：每天跟网易云同步当日 30 首，支持一键收藏到歌单
- 音质：标准 / 较高 / 极高 / 无损 / Hi-Res 五档，播放页刻字显示实际码率
- 全屏沉浸、键盘快捷键（空格播放、方向键切歌、F 全屏）、系统媒体控制

## 本地运行

```bash
node server/index.js
# open http://localhost:3210
```

## 技术构成

- 前端：单文件原生 JS（`public/index.html`），无框架
- 接口层：自研网易云 eapi / weapi 协议实现（`lib/netease.js`），不引入第三方播放器或接口项目代码
- 服务端：Vercel serverless（`api/`）与本地 Node 服务器（`server/`）双实现
- 客户端：Tauri v2，Windows / Android / iOS 各自独立仓库；网页版由 Windows 仓库经 Vercel 部署

## 说明

个人学习与自用项目，与网易云音乐官方无关。音源通过自研接口层访问，
请使用本人账号登录。欢迎 Star，欢迎提 Issue 聊聊你想要的功能。
