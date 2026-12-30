<p align="center"><img src="docs/paperside.svg" width="68" alt="PaperSide"></p>

<h1 align="center">PaperSide · 页外</h1>
<p align="center"><strong>阅读，不止于纸张之内。</strong></p>
<p align="center">简体中文 · <a href="README.en.md">English</a></p>

<p align="center">
  <a href="https://github.com/JiabinMint/PaperSide/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JiabinMint/PaperSide?color=086c65"></a>
  <a href="https://github.com/JiabinMint/PaperSide/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JiabinMint/PaperSide/total?color=086c65"></a>
  <a href="https://github.com/JiabinMint/PaperSide/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/JiabinMint/PaperSide?style=flat&amp;color=086c65"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-086c65"></a>
</p>

**页外**是一款面向论文阅读的 Windows PDF 阅读器。选中一段原文，把问题写在页边。读到实验结果时，可以把前面的结构图留在右边，边看边记。

**[下载 Windows x64 单文件版](https://github.com/JiabinMint/PaperSide/releases/latest/download/PaperSide-win-x64.exe)** · [版本与校验文件](https://github.com/JiabinMint/PaperSide/releases/latest) · [反馈问题](https://github.com/JiabinMint/PaperSide/issues)

![选中论文原文，写下问题，拖动带连线的便笺，再打开双视图](docs/demo.gif)

## 哪种阅读方式适合你？

| 阅读场景 | 在页外怎么做 |
| --- | --- |
| 看完摘要，想记一句疑问 | 选中文字，点「摘录到页外并连线」。拖动便笺时连线会跟随 |
| 推导公式，想对照符号定义 | 按 `Ctrl + Shift + D` 打开双视图，右侧单独翻页和缩放，左侧继续写 |
| 准备组会，想分享带批注的论文 | 按 `Ctrl + Shift + S`，选择「逐页扩展」。导出时会展开折叠便笺 |
| 想把笔记整理到个人知识库 | 导出 Markdown，并保留同名 `.assets` 图片目录 |

## 下载与使用

1. 打开 [Releases](https://github.com/JiabinMint/PaperSide/releases)，在发布附件中下载 `PaperSide-win-x64.exe`。
2. 双击运行，按 `Ctrl + O` 选择 PDF。也可以把文件拖到 EXE 图标上。
3. 点击「笔记模式」，在页边双击新建便笺。想先试用，可以打开首页的「试写示例」。

适用于 64 位 Windows 10 / 11，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。无需安装 Node.js、Python 或单独下载 DLL。首次运行会在本机解压程序资源。

## 常用操作

在主阅读区双指滑动可平移页面，双指捏合可缩放。右下角锁定页面大小后仍可平移。

| 操作 | 入口 |
| --- | --- |
| 同一篇论文对照不同页，或两篇论文并排 | `Ctrl + Shift + D`，右侧选择论文，左侧编辑 |
| 拆分或合并阅读窗口 | 有多个标签时，把标签拖到正文区或窗外松开。拖到另一个页外窗口即可合并，也可右键标签移动 |
| 按研究方向整理多份 PDF | 右键标签，创建彩色分组 |
| 记公式和表格 | 在便笺中输入 `/gs`、`/bg`，输入 `/` 了解更多命令 |
| 快速整理页边笔记 | 「整理便笺」可自动排版、折叠或展开，`Ctrl + Z` 撤销 |
| 修改字号、阅读配色和划线样式 | `Ctrl + ,` 打开设置中心 |
| 分享和打印 | 导出逐页扩展 PDF、整幅画布或 Markdown |

[完整使用说明](使用说明.txt)

![双视图与页边笔记](docs/reading.png)

## 数据与备份

在「设置中心 → 数据 → 更改目录」选择专用文件夹，确认后立即生效。已有笔记和备份会复制过去，原文件保留。同名内容不一致时，可取消操作或先备份目标文件。点击「恢复默认目录」可切回。最近打开、索引和程序缓存仍由本机管理。

原 PDF 保持不变。默认数据目录为 `%LOCALAPPDATA%\MarginReader`，包含笔记、会话和最近文件路径。笔记保存在本地，未加密。请同时备份原论文和当前笔记文件夹。导出的 PDF 保留折叠便笺全文，其中笔记已转为图像。

程序资源和第三方许可位于 `Bundles\<版本标识>\`，退出后可清理旧资源。若 EXE 旁存在 `portable.flag` 或 `Data` 目录，阅读数据会保存在该目录下的 `Data` 中。分享时只发送 EXE。

## 本地构建

在 Windows x64 上准备 Node.js 22 或 24、Windows PowerShell 和 .NET Framework 4.8。首次构建从 NuGet 获取固定版本的 WebView2 SDK 并检查 SHA-256。

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
npm.cmd run test:native
npm.cmd run release
```

- 开发版位于 `bin/Margin.exe`。浏览器测试需要本机 Edge，覆盖多标签、便笺、双视图和导出等功能。原生测试使用独立临时目录。
- 发布版位于 `dist/PaperSide-win-x64.exe`，校验值位于 `dist/SHA256SUMS.txt`。推送与 package.json 版本一致的标签（例如 v1.0.1）后，GitHub Actions 会构建、测试并发布这两个文件。也可以在 Actions 手动运行 Windows 构建，下载构建产物。
- `src/` 包含阅读器界面和 `notes/` 笔记模块，`native/` 管理 Windows 窗口、资源加载与本机文件，`scripts/` 放构建工具，`tests/` 放自动化测试。
- 请勿提交 `bin/`、`dist/`、`tmp/`、`sdk/`、`output/` 或用户数据。

## 许可

PaperSide 的原创代码采用 [MIT 许可证](LICENSE)。第三方组件保留各自的许可证。
