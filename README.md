# ConfDoc

[简体中文](README.zh-CN.md) · [Download](https://github.com/wkmcyz/obsidian-conf-doc/releases/latest) · [Report an issue](https://github.com/wkmcyz/obsidian-conf-doc/issues)

Keep a checklist for each team in a single Markdown table. Press Enter to continue a task inside its cell, drag rows to reorder your work, and use the same formatting controls in paragraphs and cells.

ConfDoc runs in **Live Preview on Obsidian desktop**. It follows the app language for Simplified Chinese and English, with English as the fallback. It works offline with no other plugins, accounts or external services.

![A launch checklist in ConfDoc with multiline tasks, status labels and text highlights](docs/en.png)

## Install

1. Download the `conf-doc-<version>.zip` installation package from [Releases](https://github.com/wkmcyz/obsidian-conf-doc/releases). The automatic GitHub source archives are for development.
2. Extract the `conf-doc` folder into `<vault>/.obsidian/plugins/`. Check that `main.js`, `manifest.json` and `styles.css` are directly inside `conf-doc/`.
3. Reload Obsidian, enable **ConfDoc** under **Settings → Community plugins**, and open a Markdown note in Live Preview.

Try the editor on a copy of a note first. If another extension replaces Markdown tables, disable one of the two table editors before editing.

**Upgrading from the local Doc Table Flow builds** — Disable `doc-table-flow` before enabling `conf-doc`. Both read the same table metadata. With Obsidian closed, you can copy your old `data.json` into the new folder before the first launch. Reassign custom plugin commands under **Settings → Hotkeys**. No conversion of existing notes is needed.

## Toolbar position

Formatting tools share the navigation row with the back and forward buttons, note title and view controls. In narrow panes, scroll the tools using the chevrons, mouse wheel or trackpad. When the navigation bar is hidden or too small, the toolbar returns to its own row. To give formatting tools their own row, turn off **Show formatting tools in the navigation bar** in **Settings → ConfDoc**.

Select or edit a cell to show a second row of tools for that table. Insert or delete rows and columns, merge or split cells, set a background color or align columns. The row shows task progress when space permits. It disappears when you return to a paragraph or leave the pane. If the formatting toolbar is off, the table row also includes task and list buttons.

## Insert emoji

In a paragraph or table cell, type `:` to open a grid of recent and popular emoji. Filter with a Chinese or English keyword such as `:火`, `:完成` or `:smile`.

- Move with the four arrow keys or hover over an emoji. A tooltip above or below the grid shows its name and shortcode. For example, type `:rocket` and press Enter to insert 🚀.
- Press **Enter** or click to insert. **Esc** closes the grid and keeps your text. Undo restores the original query.

The smile button opens a searchable picker. To use only the button or a custom hotkey, turn off **Suggest emoji after a colon** in **Settings → ConfDoc**. Assign a hotkey to **ConfDoc → Insert emoji** under **Settings → Hotkeys**.

Search works offline. The plugin saves up to eight recent emoji in this vault’s preferences. It inserts Unicode characters directly into Markdown. Appearance and support for newer characters depend on the system font. See [data credits](THIRD-PARTY-NOTICES.txt).

## Paste a table

In Live Preview, paste a table from a spreadsheet or web page into a paragraph. ConfDoc creates a Markdown table with the first row as the header. Plain text needs tabs between columns, line breaks between rows and at least two rows with the same number of columns (two or more). Code blocks keep the original text.

Inside a table, pasting replaces the rectangle starting at the active cell or the top left of a selection. The table grows as needed. Undo once to restore the previous contents and size. Split merged cells in the destination first. ConfDoc imports text and line breaks. Source styles, formulas and merge layout are omitted.

## Try a grouped checklist

Type `/table` on an empty line and choose **Insert grouped checklist**. Click a cell and type `[]` followed by a space to start a task. Click its checkbox or use the checklist shortcut. The counter above the table tracks completion.

| Action | How |
| --- | --- |
| Continue a list or checklist inside the cell | Enter. Shift + Enter also continues a task by default. Turn this off in settings for a plain line break. |
| Toggle a task | Cmd + L on macOS, Ctrl + L on Windows or Linux by default. Custom bindings take precedence. |
| Move left or right while editing | At the start of the cell, ← goes to the end of the cell on the left. At the end, → goes to the start of the cell on the right. Both stay in the same row. |
| Move up or down while editing | ↑ or ↓ moves one visual line at a time, then into the next cell in the same column. |
| Move between the note and a table | ↓ above the table enters the header. ↑ below it enters the last row. Reverse direction at the edge to return to the note. If the table touches the start or end of the file, leaving on that side adds one editable line. |
| Move to the next or previous cell | Tab or Shift + Tab |
| Reorder a row or column | Drag its handle. Drag a column edge to resize it. |
| Style text | Select text and use the top toolbar. A floating toolbar also appears inside cells. |
| Reuse a color | Choose the arrow to pick a color. The adjacent icon applies the saved color. |
| Add a status | Pick a status at the cursor or select existing text to keep its wording. |

The formatting toolbar also includes headings, emphasis, underline, strikethrough, links and lists. Table controls include column alignment, cell tint, merge, split and row or column removal.

## Storage, compatibility and privacy

- Editing updates the current note. The plugin does not scan or rewrite the vault on startup. It makes no network requests, collects no telemetry and saves preferences in the plugin's `data.json`.
- Multiline cells use `<br>`. Text colors, backgrounds, underline and statuses use inline HTML spans. Widths, cell colors and merge regions live in an HTML comment starting with `<!-- dtf:v1` immediately below the table. Move the comment with the table.
- Disabling ConfDoc leaves that Markdown and HTML in place. Merged cells retain their original contents and may display separately outside Live Preview. Other task indexers may skip tasks inside tables.
- Live Preview provides the editing controls. Reading view has limited checkbox support. Source mode shows the stored text. The first row is a header. Nested tables, blockquoted tables and irregular column counts are outside the supported editing model.
- The shortcut adapter reads internal Obsidian command and hotkey interfaces. App updates may affect custom bindings. Please report the app version, platform, steps to reproduce and a small example with personal information removed.

See [development and testing](DEVELOPMENT.md) and the [MIT license](LICENSE).
