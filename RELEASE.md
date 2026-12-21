## ConfDoc 3.2.1

Formatting tools now share the navigation row in desktop Live Preview. The note title and view controls remain available. In narrower panes, use the small arrows or scroll horizontally to reach the remaining tools.

When the header is hidden or the pane is too narrow, the toolbar returns to the top of the editor. To keep a separate toolbar, turn off **Show formatting tools in the navigation bar** under **Settings → ConfDoc**.

格式栏现在与后退、前进和阅读按钮共用一行。窄分屏可以用小箭头、触控板或滚轮横向滚动。要恢复原来的两行布局，在「设置 → ConfDoc」关闭「格式栏与导航栏同行」。

**Manual installation** — Extract `conf-doc-3.2.1.zip` into your vault's `.obsidian/plugins/` directory. Reload Obsidian and enable ConfDoc. GitHub's source archives contain the project files.

**Existing local installations** — Disable `doc-table-flow` first. ConfDoc preserves its table layout comments. Copy your settings file if needed and reassign plugin hotkeys under the new name. See the [upgrade guide](https://github.com/wkmcyz/obsidian-conf-doc#install).

**Compatibility** — Desktop Live Preview. Text styling uses inline HTML and table layout uses an HTML comment. Test on a copy of important notes first. Custom shortcut support uses internal Obsidian interfaces. Testing used an isolated browser with CodeMirror and simulated host APIs. The minimum app version and full native desktop workflows have not been verified.

[中文使用说明](https://github.com/wkmcyz/obsidian-conf-doc/blob/main/README.zh-CN.md) · [Report an issue](https://github.com/wkmcyz/obsidian-conf-doc/issues)
