## ConfDoc 3.2.0

Insert emoji in paragraphs and table cells in desktop Live Preview.

- Type `:` for recent emoji or search in English or Chinese. Try `:rocket`, `:bug` or `:完成`.
- Press ↑ or ↓ to choose and Enter to insert, or click a result. Esc leaves your query in place.
- Open the smile button or bind a shortcut to **Insert emoji**. You can disable colon suggestions in ConfDoc settings.
- Search works offline. Notes store Unicode characters. ConfDoc remembers up to eight recent choices per vault.

在正文和表格单元格中输入英文冒号 `:` 或点击笑脸，即可用中文和英文离线搜索表情。用方向键选择，回车插入，Esc 取消。可在 ConfDoc 设置中关闭冒号触发。

**Manual installation** — Extract `conf-doc-3.2.0.zip` into your vault's `.obsidian/plugins/` directory. Reload Obsidian and enable ConfDoc. GitHub's source archives contain the project files.

**Existing local installations** — Disable `doc-table-flow` first. ConfDoc preserves its table layout comments. Copy your settings file if needed and reassign plugin hotkeys under the new name. See the [upgrade guide](https://github.com/wkmcyz/obsidian-conf-doc#install).

**Compatibility** — Desktop Live Preview. Text styling uses inline HTML and table layout uses an HTML comment. Test on a copy of important notes first. Custom shortcut support uses internal Obsidian interfaces. Testing used an isolated browser with CodeMirror and simulated host APIs. The minimum app version and full native desktop workflows have not been verified.

[中文使用说明](https://github.com/wkmcyz/obsidian-conf-doc/blob/main/README.zh-CN.md) · [Report an issue](https://github.com/wkmcyz/obsidian-conf-doc/issues)
