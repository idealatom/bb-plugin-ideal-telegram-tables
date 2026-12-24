# Telegram Tables for bb

Hover over a Markdown table in an assistant reply, click **Copy for Telegram**,
then paste into Telegram. The table stays as it was in bb. Only that table
goes to the clipboard, including the triple backticks Telegram uses for a code block.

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

- A bb content script adds a button beside each rendered reply table, including older replies. It reads cell text at click time. Links contribute their labels. Whitespace inside a cell becomes a single space.
- The plugin uses bb's clipboard writer. It makes no network requests and stores no chat data. As with other bb content scripts, install only code you trust.
- Each line has a budget of 50 monospace characters, including separators. Wider tables split into groups in the same code block. The first column repeats in each group so you can match rows. Long cell text wraps within the column.
- Emoji widths and line wrapping depend on the recipient's font and screen. Narrow screens can still wrap lines. Cells containing triple backticks cannot be copied safely inside the code block.
- The plugin depends on bb's chat markup. Changes to the message or table structure may require a plugin update.
