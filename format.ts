import stringWidth from "string-width";

const fence = "```";
const limit = 50;
const divider = " │ ";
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
  const rule = columns.map(({ width }) => "─".repeat(width)).join("─┼─");
  const lines: string[] = [];
  for (const [i, row] of rows.entries()) {
    const total = i === rows.length - 1 && /^(?:итого|всего|total)$/i.test(row[0]);
    if (i === 1 || (i > 1 && total)) lines.push(rule);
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

/** Format the displayed labels, without copying link targets or Markdown syntax. */
export function telegramTable(table: HTMLTableElement): string {
  const rows = Array.from(table.rows, row => Array.from(row.cells, cell => {
    const text = cell.innerText.replace(/\s+/g, " ").trim();
    if (text.includes(fence)) throw new Error("A cell contains triple backticks.");
    return text;
  }));
  const [heading, ...body] = rows;
  const columns = heading.map((_, index) => {
    const values = body.map(row => row[index]).filter(Boolean);
    return {
      index,
      width: rows.reduce((w, row) => Math.max(w, stringWidth(row[index])), 1),
      right: table.rows[0].cells[index].style.textAlign === "right"
        || (values.length > 0 && values.every(value => numericValue.test(value))),
    };
  });
  const groups = groupColumns(columns).map(group => renderGroup(rows, group));
  return [fence, groups.join("\n\n"), fence].join("\n");
}
