<p align="center"><img src="docs/paperside.svg" width="68" alt="PaperSide"></p>

<h1 align="center">PaperSide · 页外</h1>
<p align="center"><strong>Read beyond the margins.</strong></p>
<p align="center"><a href="README.md">简体中文</a> · English</p>

<p align="center">
  <a href="https://github.com/JiabinMint/PaperSide/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JiabinMint/PaperSide?color=086c65"></a>
  <a href="https://github.com/JiabinMint/PaperSide/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JiabinMint/PaperSide/total?color=086c65"></a>
  <a href="https://github.com/JiabinMint/PaperSide/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/JiabinMint/PaperSide?style=flat&amp;color=086c65"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-086c65"></a>
</p>

**PaperSide** is a lightweight Windows PDF reader for research papers. Link a note to a passage, keep a figure in view while you read the results, and export the annotated paper. Your original PDF stays unchanged.

**[Download for Windows x64](https://github.com/JiabinMint/PaperSide/releases/latest/download/PaperSide-win-x64.exe)** · [Releases & checksums](https://github.com/JiabinMint/PaperSide/releases/latest) · [Report an issue](https://github.com/JiabinMint/PaperSide/issues)

![Select a passage, write a linked margin note, drag it and open a second view](docs/demo.gif)

## Try it in a minute

1. Download `PaperSide-win-x64.exe` and run it. Windows 10 or 11 x64, .NET Framework 4.8 and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) are required. No account or separate Node.js installation is needed.
2. Press `Ctrl + O` to open a paper or click **试写示例** to try the sample. The desktop interface is currently in Simplified Chinese.
3. Turn on **笔记模式** (notes) and double-click beside the page. Select a passage and choose **摘录到页外并连线** to link it to a note. Move the note and the line follows.

## Reading tools

| Task | How |
| --- | --- |
| Compare a figure with the results | Press `Ctrl + Shift + D`. Pick the same paper or another open tab on the right. Edit on the left. |
| Navigate on a touchpad | Pan with two fingers and pinch to zoom. The zoom lock still allows panning. |
| Write an equation or table | Type `/gs` for LaTeX, `/bg` for a table or `/` for the command list. |
| Organize notes | Use **整理便笺** to collapse, expand or arrange notes on the current page. Undo with `Ctrl + Z`. |
| Split or merge windows | With multiple tabs open, drag one onto the page or outside the window to preview a new window. Drop it onto another PaperSide window to merge. |
| Group papers by topic | Right-click a tab and choose a group color. |
| Share notes | Press `Ctrl + Shift + S` to export an expanded PDF, a single canvas or Markdown with an assets folder. |

![Compare two pages side by side in PaperSide](docs/reading.png)

## Local data

PaperSide reads PDFs offline. It saves editable notes separately in `%LOCALAPPDATA%\MarginReader\Notes` by default. Use `Ctrl + ,` → **数据** → **更改目录** to copy your notes to another folder and switch the save location. Keep backups of both the PDFs and notes. Local data is unencrypted.

The expanded PDF export keeps the original page content and renders notes as images, including the full text of collapsed notes. For Markdown, keep the matching `.assets` folder. Scanned documents have no built-in OCR. Password-protected PDFs are unsupported.

## Build on Windows

Use Node.js 22 or 24, Windows PowerShell, .NET Framework 4.8 and Edge. The first build downloads a pinned WebView2 SDK from NuGet and checks its SHA-256.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
npm.cmd run test:native
npm.cmd run release
```

The development executable is in `bin/`. Release builds and their SHA-256 checksums are in `dist/`.

## License

PaperSide’s original code is available under the [MIT License](LICENSE). Third-party components retain their own licenses.
