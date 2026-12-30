# Telegram Tables for bb

Right-click a cell or header in a Markdown table in an assistant reply and
choose **Copy to Telegram**. Paste into Telegram to share just that table,
including the triple backticks Telegram uses for a code block.

Hovering leaves the text above the table visible. Links and selected text
keep their usual context menus. Press Escape or click outside to dismiss
the menu without copying.

| City | Orders | Growth |
| --- | ---: | ---: |
| London | 128 | +15% |
| Tokyo | 94 | +8% |
| Dublin | 37 | −3% |

The clipboard contains

````text
```
City   │ Orders │ Growth
───────┼────────┼───────
London │    128 │   +15%
Tokyo  │     94 │    +8%
Dublin │     37 │    −3%
```
````

## Install

Requires [bb](https://getbb.app/) 0.52 or later. To install directly from this repository, run

```sh
bb plugin install https://github.com/idealatom/bb-plugin-telegram-tables
```

For local development, run these commands from the repository root with Node.js 22 and npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
bb plugin install .
```

After edits, run `npm run build` and `bb plugin reload telegram-tables`.

## How it works

- A bb content script listens for context menu requests on reply tables, including older replies. It reads cell text when you choose the command. Links contribute their labels. Whitespace inside a cell becomes a single space.
- The plugin uses bb's clipboard writer. It makes no network requests and stores no chat data. As with other bb content scripts, install only code you trust.
- Each line has a budget of 50 monospace characters, including separators. Wider tables split into groups in the same code block. The first column repeats in each group so you can match rows. Long cell text wraps within the column.
- Emoji widths and line wrapping depend on the recipient's font and screen. Narrow screens can still wrap lines. Cells containing triple backticks cannot be copied safely inside the code block.
- The plugin depends on bb's chat markup. Changes to the message or table structure may require a plugin update.
