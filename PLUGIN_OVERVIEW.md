Select part of an assistant reply or of a Markdown file open in the side panel, press **⌘C** or **Ctrl+C** and paste into Telegram. You can include several tables and the text between them. Text outside tables keeps its Markdown syntax. Selections without tables copy as usual.

**Format tables on copy** is on by default. It applies wherever you paste. Turn it off in **Ideal Telegram Tables → Settings** to keep bb's original clipboard formats. You can always right-click a table cell or header and choose **Copy to Telegram** to copy just that table. Links and selected text keep their usual context menus.

## Choose a format

**Copy format** applies to regular copying and the **Copy to Telegram** menu command.

- **Standard** works with a free Telegram account and is the default. It aligns columns in a code block, wraps long cells and splits wide tables into groups up to 34 characters across. Each group repeats the first column. Narrow screens may wrap further.
- **Premium** is experimental. It copies each table in one piece for the rich text editor in **Telegram for macOS**. It requires a paid Telegram Premium account, the native Mac app and bb running locally on the same Mac. Telegram Desktop and remote bb sessions are unsupported. The clipboard format is private and may change.

The plugin works with the current copy event or the table you click. It never reads your system clipboard or sends a Telegram message.
