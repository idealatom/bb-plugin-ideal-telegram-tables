import stringWidth from "string-width";

const fence = "```";
const numericValue = /^[+−-]?\p{Sc}? ?\d[\d., ]*(?:[%‰]|\p{Sc})?$/u;

/** Format the displayed labels, without copying link targets or Markdown syntax. */
export function telegramTable(table: HTMLTableElement): string {
  const rows = Array.from(table.rows, row => Array.from(row.cells, cell => {
    const text = cell.innerText.replace(/\s+/g, " ").trim();
    if (text.includes(fence)) throw new Error("A cell contains triple backticks.");
    return { text, width: stringWidth(text) };
  }));
  const [heading, ...body] = rows;
  const columns = heading.map((_, index) => {
    const values = body.map(row => row[index].text).filter(Boolean);
    return {
      width: rows.reduce((w, row) => Math.max(w, row[index].width), 0),
      right: table.rows[0].cells[index].style.textAlign === "right"
        || (values.length > 0 && values.every(value => numericValue.test(value))),
    };
  });
  const separator = columns.map(({ width }) => "─".repeat(width)).join("─┼─");
  const lines = [fence];
  for (const [i, row] of rows.entries()) {
    const total = i === rows.length - 1 && /^(?:итого|всего|total)$/i.test(row[0].text);
    if (i === 1 || (i > 1 && total)) lines.push(separator);
    lines.push(row.map(({ text, width }, j) => {
      const padding = " ".repeat(columns[j].width - width);
      return columns[j].right ? padding + text : text + padding;
    }).join(" │ ").trimEnd());
  }
  return [...lines, fence].join("\n");
}
