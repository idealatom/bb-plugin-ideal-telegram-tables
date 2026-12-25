import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";

interface Table {
  rows: string[][];
  columns: { width: number; right: boolean }[];
}

// Telegram for macOS decodes its editor clipboard fragment as a Document.
// Every cell and paragraph has its own identity, even when the text repeats.
function paragraphBlock(text: string, bold = false) {
  const paragraph = {
    alignment: "natural", firstLineIndent: 0, headIndent: 0,
    paragraphSpacingBefore: 0, paragraphSpacingAfter: 0, lineHeightMultiple: 1,
  };
  return {
    type: "paragraph" as const,
    value: { id: randomUUID(), style: "body", paragraph, runs: [{ text, attributes: { bold } }] },
  };
}

function tableBlock({ rows, columns }: Table) {
  const table = {
    id: randomUUID(), compact: true, bordered: true,
    columns: columns.map(({ width }) => ({ width: Math.min(320, Math.max(72, width * 9 + 24)) })),
    rows: rows.map((row, i) => ({
      id: randomUUID(),
      cells: row.map((text, j) => ({
        id: randomUUID(), isHeader: i === 0, colspan: 1, rowspan: 1,
        horizontalAlignment: columns[j].right ? "right" : "left",
        verticalAlignment: "top",
        blocks: [paragraphBlock(text, i === 0)],
      })),
    })),
  };
  return { type: "table" as const, value: table };
}

type Parts = (string | Table)[];

export function makeDocument(parts: Parts) {
  const blocks = [];
  for (const part of parts) {
    if (typeof part === "string") {
      for (const line of part.split("\n")) blocks.push(paragraphBlock(line));
    } else {
      blocks.push(tableBlock(part));
    }
  }
  return { schemaVersion: 1, layoutDirection: "auto", blocks };
}

// Use the system AppKit bridge. The script is constant, table data travels
// over stdin and never becomes shell arguments or executable source.
const writeClipboard = `
ObjC.import("AppKit");
const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
const payload = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding)));
const type = "org.telegram.macos.richtexteditor.fragment";
const fragment = $(payload.fragment).dataUsingEncoding($.NSUTF8StringEncoding);
const item = $.NSPasteboardItem.alloc.init;
if (!item.setStringForType(payload.text, $.NSPasteboardTypeString) || !item.setDataForType(fragment, type))
    throw new Error("Cannot create clipboard item");
const board = $.NSPasteboard.generalPasteboard;
board.clearContents;
if (!board.writeObjects($.NSArray.arrayWithObject(item)) || !board.dataForType(type).isEqualToData(fragment))
    throw new Error("Cannot write Telegram table");
`;

export function writePremium(parts: Parts, signal: AbortSignal): Promise<void> {
  const payload = JSON.stringify({
    text: parts.map(part => typeof part === "string" ? part :
      part.rows.map(row => row.join("\t")).join("\n")).join("\n\n"),
    fragment: JSON.stringify(makeDocument(parts)),
  });
  return new Promise((resolve, reject) => {
    const child = execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", writeClipboard],
      { signal, timeout: 5000 }, error => {
        if (error) reject(new Error("macOS could not write the Telegram table."));
        else resolve();
      });
    child.stdin!.on("error", reject).end(payload);
  });
}
