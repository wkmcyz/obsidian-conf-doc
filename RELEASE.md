## ConfDoc 3.2.6

Press ↓ just above a table or ↑ just below it to enter the column under the cursor. Reverse direction at the top or bottom to return to the note. At a file boundary, leaving the table adds one editable line. Undo once to remove it.

在表格上方按 ↓ 进入表头，在下方按 ↑ 进入末行。按相反方向键可以回到正文，光标尽量保持原来的横向位置。表格紧贴文件开头或结尾时，向外移动会补一个可撤销的空行。

At the start of a cell, press ← to edit the end of the cell on the left. At the end, press → to edit the start of the cell on the right. Press ↑ or ↓ to move line by line. At the first or last visual line the cursor moves into the same column of the adjacent row. You can keep typing without pressing Esc or clicking again.

在单元格开头按 ← 进入左格末尾，在末尾按 → 进入右格开头。空单元格直接切换。按 ↑ 或 ↓ 可以逐行移动。到第一行或最后一行时，光标直接进入同列的上一个或下一个单元格，可继续输入。

Paste a spreadsheet range, web table or rectangular tab-separated text into Live Preview to create a Markdown table. Inside a table, pasting replaces a rectangle from the active cell and adds rows or columns as needed. Undo once to restore the original table.

在实时预览的正文中粘贴电子表格、网页表格或用 Tab 分列的多行文本，可直接生成 Markdown 表格。粘贴到已有表格时，从当前格开始覆盖相应区域，表格会按需扩展，整次粘贴可一次撤销。

**Manual installation** — Extract `conf-doc-3.2.6.zip` into your vault's `.obsidian/plugins/` directory. Reload Obsidian and enable ConfDoc. GitHub's source archives contain the project files.

**Existing local installations** — Disable `doc-table-flow` first. ConfDoc preserves its table layout comments. Copy your settings file if needed and reassign plugin hotkeys under the new name. See the [upgrade guide](https://github.com/wkmcyz/obsidian-conf-doc#install).

**Compatibility** — Desktop Live Preview. Text styling uses inline HTML and table layout uses an HTML comment. Test on a copy of important notes first. Custom shortcut support uses internal Obsidian interfaces. Testing used an isolated browser with CodeMirror and simulated host APIs. The minimum app version and full native desktop workflows have not been verified.

[中文使用说明](https://github.com/wkmcyz/obsidian-conf-doc/blob/main/README.zh-CN.md) · [Report an issue](https://github.com/wkmcyz/obsidian-conf-doc/issues)
