# 页外 Margin

Windows x64 的离线 PDF 阅读和笔记程序。运行说明见 [使用说明](使用说明.txt)。

## 接手开发

从本目录执行构建命令，编译完成后运行 `bin\Margin.exe`。修改源码后需要重新构建。启动前请正常退出旧版窗口，避免 Windows 单实例机制将请求转到旧版。

- `Host.cs` 负责 WinForms 窗口、WebView2 消息、本机文件和保存。用户数据在 `%LOCALAPPDATA%\MarginReader`，开发测试用下文的隔离程序。
- `index.html`、`app.js`、`style.css` 负责启动页、PDF 阅读、标注和导出。最近打开记录存入 `recent.json`，置顶顺序独立存入 `pinned.json`，两者均按完整路径识别文件。
- `workspace.js` 和 `workspace.css` 负责标签、分组、主题及窗口按钮样式。编辑器与斜杠命令在 `note-input.js` 和 `commands.js`。
- `build.cjs` 用 esbuild 打包前端，并调用 Windows 的 C# 编译器。生成的 `bin/ui/app.js` 会在下次构建时覆盖，请修改根目录源码。

## 本地构建

在 Windows PowerShell 下使用 Node 22+ 和 .NET Framework 4.8。首次拉取依赖时执行

```powershell
npm.cmd ci --ignore-scripts
curl.exe -fLsS https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg -o wv.zip
Expand-Archive wv.zip -DestinationPath sdk
npm.cmd run build
```

分发 bin 下的 Margin.exe、三个 DLL、ui 和 licenses 文件夹以及使用说明。不要分发测试版 Test.exe。程序运行时无需 Node 或 Python。

## 验证

- 在 PowerShell 中设置 `$env:RECENT_ONLY='1'` 后运行 `node check.cjs`，检查滑出按钮、置顶排序、取消、同名文件、移除和键盘操作。结束后用 `Remove-Item Env:RECENT_ONLY` 清除开关。测试本机读写可先执行 `node build.cjs --test`，再设置 `$env:MARGIN_RECENTTEST='1'` 并运行 `Start-Process .\bin\Test.exe -Wait -WindowStyle Hidden`，结果见 `tmp/native.log`。

- 在 PowerShell 中设置 `$env:WORKSPACE_ONLY='1'` 后运行 `node check.cjs`，测试多标签、分组、配色、错误恢复和导出。Windows 单实例转发另用 `MARGIN_MULTITEST=1` 和 Test.exe 验证，启动两个进程并传入合计三份不同的 PDF，结果写入 tmp/native.log。

- 便笺命令在 commands.js 集中定义。check.cjs 会调用 check-commands.cjs，逐条验证命令并检查勾选状态和代码块恢复。仅测试命令时可在 PowerShell 中设置 `$env:COMMANDS_ONLY='1'`。

- 在安装了 Edge 的开发机上运行 `node check.cjs [本地测试论文.pdf]`。使用离线浏览器路由和模拟的系统对话框消息，截图放在 output/playwright，导出 PDF 放在 tmp。若 tmp 下有 rotated.pdf，还会测试旋转页面。首次运行先建好 tmp 目录。
- 使用 `node build.cjs --test` 编译隔离测试程序，从项目根目录连续两次启动 bin/Test.exe。首轮写入示例笔记，次轮恢复并导出。数据在 tmp/sandbox，日志在 tmp/native.log。
- Host.cs 管理窗口、文件选择、本机数据、同路径编辑锁和另存。app.js 以 PDF.js 的页面坐标存储笔记，视口缩放独立于内容，逐页导出用 PDF 逆变换恢复旋转与裁切偏移。
- 可编辑状态和最近文件路径仅存放在当前 Windows 用户配置目录，未加密。分享时只需交付导出的 PDF。
