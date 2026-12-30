# Ideal Telegram Tables

Select part of an assistant reply, or of a Markdown file open in the side
panel, and press **⌘C** or **Ctrl+C**. Tables in the selection are formatted
for Telegram. The surrounding text keeps its Markdown syntax. Paste the result
into Telegram.

![A selection containing a heading, a table and the total in bb](screenshots/selection.png)

To copy just one table, right-click a cell or header and choose **Copy to Telegram**.
This works in both assistant replies and rendered Markdown files, even when
automatic formatting is off. Links and selected text keep their usual context
menus. Press Escape or click outside the menu to dismiss it.

## Settings

Open **Plugins → Installed plugins → Ideal Telegram Tables → Settings**.

- **Format tables on copy** is on by default. It affects selections with
  tables regardless of where you paste. Switch it off for bb's usual copy.
  Selections without tables are always left alone.
- **Copy format** applies to regular copying and the **Copy to Telegram**
  menu command.

### Standard (default)

Works with a free Telegram account. The clipboard includes the triple backticks.

````text
```
City  │Orders│Growth
──────┼──────┼──────
London│   128│  +15%
Tokyo │    94│   +8%
Dublin│    37│   −3%
```
````

Lines have a budget of 34 monospace characters, including separators.
Wide tables split into column groups in one code block. Each group repeats
the first column. Long cells wrap. Emoji widths and line breaks can vary
by device. A cell containing triple backticks cannot go inside this code block.

### Premium (experimental)

Requires a Telegram Premium subscription, [Telegram for macOS](https://macos.telegram.org/)
with its rich text editor, and local bb on the same Mac. Paste into the rich
text editor. Each table stays whole, up to 20 columns and 500 rows including
the header. Telegram Desktop, other platforms and remote bb sessions are
unsupported.

The plugin uses a private Telegram clipboard format. We've checked the
clipboard data against Telegram's document decoder. Pasting with a Premium
account still needs confirmation. Other apps may paste the plain-text
representation with tab-separated cells.

## What gets copied

- The menu command reads visible cell labels when chosen. For regular copying,
  the plugin uses bb's Markdown and HTML from the current copy event. It formats
  top-level tables and keeps fenced examples intact. It never reads the system clipboard.
- Standard writes plain text for selections with tables so rich-text apps
  use the Telegram version. For Premium selections with tables,
  the plugin passes the selected content to the local bb server. It uses
  macOS AppKit through `osascript`, with the content passed over standard input.
  The plugin stores no chat content and contacts no external service.
- In a file, the plugin works in the rendered preview, not in the source view.
- The plugin depends on bb's chat and file preview markup and copy event
  formats. Changes to these may require a plugin update.

## Install

Requires [bb](https://getbb.app/) 0.52 or later. To install directly from this repository, run

```sh
bb plugin install https://github.com/idealatom/bb-plugin-ideal-telegram-tables
```

The plugin used to be called Telegram Tables. If you have it installed, remove it
first with `bb plugin remove telegram-tables`. It gets no more updates, and its
settings do not carry over.

For local development, run these commands from the repository root with Node.js 22 and npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
bb plugin install .
```

After edits, run `npm run build` and `bb plugin reload ideal-telegram-tables`.
