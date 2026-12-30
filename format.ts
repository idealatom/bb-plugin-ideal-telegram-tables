import { Lexer, Parser, type Tokens } from "marked";
import stringWidth from "string-width";

const fence = "```";
// A narrow Telegram bubble can wrap even a 35–40 character code line.
const limit = 34;
const divider = "│";
const graphemes = new Intl.Segmenter();
const numericValue = /^[+−-]?\p{Sc}? ?\d[\d., ]*(?:[%‰]|\p{Sc})?$/u;

interface Column {
  index: number;
  width: number;
  right: boolean;
}

// Keep the row label in every group. When a pair is too wide, share the
// available space and give either cell the room the other one doesn't need.
function groupColumns([key, ...values]: Column[]): Column[][] {
  if (!values.length) return [[{ ...key, width: Math.min(limit, key.width) }]];
  const available = limit - divider.length;
  const widest = Math.max(...values.map(column => column.width));
  const keyLimit = Math.max(Math.floor(available / 2), available - widest);
  const first = { ...key, width: Math.min(key.width, keyLimit) };
  const groups = [[first]];
  let used = first.width;
  for (const column of values) {
    const width = Math.min(column.width, available - first.width);
    if (used + divider.length + width > limit) {
      groups.push([first]);
      used = first.width;
    }
    groups.at(-1)!.push({ ...column, width });
    used += divider.length + width;
  }
  return groups;
}

function wrap(text: string, width: number): string[] {
  if (stringWidth(text) <= width) return [text];
  const lines: string[] = [];
  let line = "";
  for (const { segment } of graphemes.segment(text)) {
    if (stringWidth(line + segment) > width) {
      const space = (line + segment).lastIndexOf(" ");
      const cut = space > 0 ? space : line.length;
      lines.push(line.slice(0, cut));
      line = (line + segment).slice(cut).trimStart();
    } else {
      line += segment;
    }
  }
  return [...lines, line];
}

function renderGroup(rows: string[][], columns: Column[]): string {
  const rule = columns.map(({ width }) => "─".repeat(width)).join("┼");
  const lines: string[] = [];
  for (const [i, row] of rows.entries()) {
    if (i === 1) lines.push(rule);
    const cells = columns.map(({ index, width }) => wrap(row[index], width));
    const height = Math.max(...cells.map(cell => cell.length));
    for (let line = 0; line < height; line++) {
      lines.push(cells.map((cell, j) => {
        const text = cell[line] ?? "";
        const padding = " ".repeat(columns[j].width - stringWidth(text));
        return columns[j].right ? padding + text : text + padding;
      }).join(divider).trimEnd());
    }
  }
  return lines.join("\n");
}

/** Take one snapshot of the visible labels, without link targets or Markdown. */
export function readTable(table: HTMLTableElement) {
  return measure(
    Array.from(table.rows, row => Array.from(row.cells, cell => cell.innerText)),
    Array.from(table.rows[0]?.cells ?? [], cell => cell.style.textAlign),
  );
}

function measure(cells: string[][], alignment: (string | null)[]) {
  const rows = cells.map(row => row.map(cell => cell.replace(/\s+/g, " ").trim()));
  const [heading, ...body] = rows;
  if (!heading?.length || body.some(row => row.length !== heading.length)) {
    throw new Error("The table is incomplete.");
  }
  const columns = heading.map((_, index) => {
    const values = body.map(row => row[index]).filter(Boolean);
    return {
      index,
      width: rows.reduce((w, row) => Math.max(w, stringWidth(row[index])), 1),
      right: alignment[index] === "right"
        || (values.length > 0 && values.every(value => numericValue.test(value))),
    };
  });
  return { columns, rows };
}

type Table = ReturnType<typeof measure>;

// bb provides the selected Markdown, including any partial tables. Keep
// prose and fenced examples verbatim. Only turn actual GFM tables into grids.
export function selectionParts(markdown: string): (string | Table)[] {
  const tokens = Lexer.lex(markdown);
  if (!tokens.some(token => token.type === "table")) return [markdown];
  const parser = new Parser();
  const label = (cell: Tokens.TableCell) => parser.parseInline(cell.tokens, parser.textRenderer);
  const parts: (string | Table)[] = [];
  let text = "";
  function flush() {
    const block = text.replace(/^\n+|\n+$/g, "");
    if (block) parts.push(block);
    text = "";
  }
  for (const token of tokens) {
    if (token.type !== "table") {
      text += token.raw;
      continue;
    }
    flush();
    const table = token as Tokens.Table;
    parts.push(measure([table.header, ...table.rows].map(row => row.map(label)), table.align));
  }
  flush();
  return parts;
}

export function telegramTable({ rows, columns }: Table): string {
  if (rows.some(row => row.some(text => text.includes(fence)))) {
    throw new Error("A cell contains triple backticks.");
  }
  const groups = groupColumns(columns).map(group => renderGroup(rows, group));
  return [fence, groups.join("\n\n"), fence].join("\n");
}
