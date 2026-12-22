# Development

Use Node.js 22 or later with npm, Chrome, zip and unzip. Run `npm ci`, then `npm run check` to lint, run unit tests, build and exercise the bundled plugin in Chrome. Set `CHROME_PATH` outside the default macOS install path. The test host uses CodeMirror and a small simulated Obsidian API. Tests run on synthetic notes and do not require access to a vault.

Keep the version in the manifest, package files and `versions.json` in sync. Run `npm run release` for a verified installation ZIP, individual GitHub assets and SHA-256 checksums in `release/`. The Git tag must equal the manifest version. Only the three runtime files in `release/` belong on the installation path. The root CSS is one input to the build.

The build reads English and Simplified Chinese labels, tags and shortcodes from the pinned `emojibase-data` development dependency. `scripts/emoji-data.mjs` produces a compact catalog in `dist/`. The bundle includes this catalog and the license notices in `THIRD-PARTY-NOTICES.txt`. No runtime data download is needed.

## 本地构建和测试

需要 Node.js 22 或更新版本和本地 Chrome。运行 `npm ci` 安装开发依赖，再运行 `npm run build`，产物是 `dist/conf-doc/` 下的四个文件。构建时会打包本地表情数据和许可声明。运行时仅由 Obsidian 提供 obsidian 和 @codemirror 的 state、view、commands 模块。

- `npm test` 覆盖 Markdown 编解码、合并、移动、列表、标题与行内格式、选区和光标映射。
- `test/table-boundary.mjs` 检查正文与表格之间的方向键移动，覆盖折行、合并单元格、横向位置、长笔记滚动、文件边界补行与撤销。
- `test/table-interaction.mjs` 检查单元格内的换行、折行、四向跨格、合并区域、表格粘贴、撤销及源码模式。剪贴板用浏览器的 DataTransfer 和 ClipboardEvent 模拟，HTML 清理接口由测试宿主提供替身。
- `test/table-toolbar.mjs` 检查顶部表格工具栏的显示时机、多表切换、进度、滚动位置和设置。运行 `node test/navigation.mjs` 时可通过 `TABLE_PREVIEW` 指定目录，生成正文、表格和表情提示的示例图。
- `test/navigation.mjs` 检查导航栏与格式栏布局、窄分屏滚动、多面板隔离、原生标题栏隐藏和重建、插件卸载与设置切换。可同时设置 `OBSIDIAN_CSS` 和 `THEME_CSS` 在浏览器中加载本地样式，使用 `NAV_PREVIEW` 指定预览图的 PNG 输出路径。
- `test/emoji.test.mjs` 和 `test/emoji.mjs` 覆盖四向网格导航、提示气泡、窄窗口、中英文检索、误触过滤、中文组字、鼠标键盘操作、两种编辑区、撤销、偏好保存和卸载。
- `test/format-shortcuts.mjs` 由浏览器测试调用。模拟的宿主在窗口捕获阶段记录漏到正文的快捷键，测试同时按原文比对表格和前后正文。修改快捷键逻辑后应检查自定义、取消绑定、焦点切换和输入法事件。
- `node test/visible-spans.mjs` 模拟 Obsidian 在光标离开后将整段 HTML 渲染为内联组件的行为。用可见文字、实际绘制宽度和 Markdown 原文共同验证颜色显示。正文的标签仅用样式隐藏，避免和这个整段组件同时替换相同的字符。独立单元格仍由内部编辑器渲染。
- `test/split-colors.mjs` 检查正文和单元格的浮动栏显示范围、两组按钮、选色与直接应用、跨编辑区复用、保存、重新加载和撤销。
- `test/editor.mjs` 对正文、嵌套编辑器执行相同操作，并对照整篇笔记。覆盖鼠标选区、弹窗焦点、组合样式、链接、退格、撤销、连续待办、源码模式和卸载。
- 打包会合并 `styles.css` 与 `editor.css`，安装时使用 dist 内的单个 `styles.css`。
- `npm run browser` 使用真实 CodeMirror、模拟的 Obsidian 宿主和较低优先级的原生表格替身运行浏览器测试。Chrome 默认位于 macOS 标准安装路径，其他环境通过 `CHROME_PATH` 指定浏览器。通过 `OBSIDIAN_CSS` 可指定额外的本地客户端样式表。
- `node test/preview.mjs` 用示例笔记生成 `docs/en.png`、`docs/zh.png` 和 `docs/emoji.png`，尺寸均为 1200 × 800。

测试只使用合成笔记，不需要 Obsidian 进程或其他社区插件。
