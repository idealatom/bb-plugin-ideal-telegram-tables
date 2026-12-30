// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { selectionParts } from "./format";
import { makeDocument } from "./premium";
import stringWidth from "string-width";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const orders = `<table>
  <thead><tr><th>Город</th><th>Заказы</th><th>Рост</th></tr></thead>
  <tbody>
    <tr><td><strong>Москва</strong></td><td>128</td><td>+15%</td></tr>
    <tr><td><a href="/city">Питер</a></td><td>94</td><td>+8%</td></tr>
    <tr><td>Казань</td><td>37</td><td>−3%</td></tr>
    <tr><td>Итого</td><td>259</td><td></td></tr>
  </tbody>
</table>`;

function reply(table: string) {
  return `<div data-message-column="assistant"><div data-markdown-preview>
    <div data-wide-block="content"><div class="overflow-x-auto">${table}</div></div>
  </div></div>`;
}

// bb nests two marked containers around a Markdown file in the side panel.
function file(table: string) {
  return `<div data-file-preview-scroll-container><div data-file-preview-scroll-container>
    <div data-markdown-preview><div data-wide-block="content"><div class="overflow-x-auto">${table}</div></div></div>
  </div></div>`;
}

const app = await loadPluginApp(() => import("./app"));
let mounted: ReturnType<typeof renderSlot>;
let resize: (targets: { target: Element }[]) => void;
function mount(success = true, copyFormat = "standard", autoFormatTables = true) {
  mounted = renderSlot(app.appOverlays[0], {}, {
    pluginId: "ideal-telegram-tables",
    settings: { copyFormat, autoFormatTables },
    rpc: { copyPremium() {
      if (!success) throw new Error("Cannot write");
      return null;
    } },
    experimental_copyToClipboard: async () => success,
  });
}

beforeEach(() => {
  // jsdom has no layout engine. Deliver resize notifications explicitly.
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: typeof resize) { resize = callback; }
    observe() {}
    disconnect() {}
  });
  Object.defineProperty(HTMLTableCellElement.prototype, "innerText", {
    configurable: true, get() { return this.textContent; },
  });
});

afterEach(() => {
  mounted?.lifecycle.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("keeps the label at the visible right edge as the pane narrows", () => {
  document.body.innerHTML = reply(orders);
  mount();
  const button = document.querySelector("button")!;
  const table = document.querySelector("table")!;
  const pane = table.closest("[data-wide-block]")!;
  const scroller = table.parentElement!;
  Object.defineProperty(button, "offsetWidth", { value: 149 });
  Object.defineProperty(scroller, "clientWidth", { get: () => pane.getBoundingClientRect().width });
  vi.spyOn(table, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 434, 211));
  const bounds = vi.spyOn(pane, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 680, 211));
  resize([{ target: table }]);
  expect(button.ariaLabel).toBe("Copy to Telegram");
  expect(button.style.getPropertyValue("--copy-edge")).toBe("434px");
  expect(button.hasAttribute("data-above")).toBe(false);
  bounds.mockReturnValue(new DOMRect(0, 0, 390, 211));
  resize([{ target: pane }]);
  expect(button.style.getPropertyValue("--copy-edge")).toBe("390px");
  expect(button.hasAttribute("data-above")).toBe(true);
  expect(button.ariaLabel).toBe("Copy to Telegram");
});

it("copies only the selected reply table, with Telegram fences and a total", async () => {
  document.body.innerHTML = orders + reply(orders) + reply(orders.replace("Москва", "Самара"));
  mount();
  const buttons = document.querySelectorAll("button");
  expect(buttons).toHaveLength(2);
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  buttons[1].click();
  await Promise.resolve();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([{ text: [
    "```",
    "Город │Заказы│Рост",
    "──────┼──────┼────",
    "Самара│   128│+15%",
    "Питер │    94│ +8%",
    "Казань│    37│ −3%",
    "Итого │   259│",
    "```",
  ].join("\n") }]);
  expect(document.querySelectorAll("a")).toHaveLength(3);
});

it("adds one button to a table in an open Markdown file and copies it", async () => {
  mount();
  document.body.innerHTML = file(orders) + `<div data-markdown-preview>${orders}</div>`;
  await Promise.resolve();
  expect(document.querySelectorAll("button")).toHaveLength(1);
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("Москва│   128│+15%");
});

it("reads the latest streamed cells and cleans up on unload", async () => {
  mount();
  document.body.innerHTML = reply(orders);
  await Promise.resolve();
  document.querySelector("td")!.textContent = "東京 🏠";
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("東京 🏠│   128");
  mounted.lifecycle.unmount();
  document.body.insertAdjacentHTML("beforeend", reply(orders));
  await Promise.resolve();
  expect(document.querySelector("button")).toBeNull();
});

it("copies a replacement table in the same scroll container after streaming", async () => {
  document.body.innerHTML = reply(orders);
  mount();
  document.querySelector("table")!.outerHTML = orders.replace("Москва", "Омск");
  await Promise.resolve();
  expect(document.querySelectorAll("button")).toHaveLength(1);
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("Омск");
});

it("keeps all columns and normalizes whitespace in a wide table", async () => {
  document.body.innerHTML = reply(`<table>
    <thead><tr><th>Region</th><th>Orders</th><th>Avg</th><th>YoY</th><th>Qty</th><th>CR</th></tr></thead>
    <tbody><tr><td>New\n York</td><td>10</td><td>$420</td><td>+5%</td><td>0</td><td>2.5%</td></tr></tbody>
  </table>`);
  mount();
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text.split("\n")[3])
    .toBe("New York│    10│$420│+5%│  0│2.5%");
});

async function copyGrid(header: string[], values: string[]) {
  document.body.innerHTML = reply(`<table>
    <thead><tr>${header.map(text => `<th>${text}</th>`).join("")}</tr></thead>
    <tbody><tr>${values.map(text => `<td>${text}</td>`).join("")}</tr></tbody>
  </table>`);
  mount();
  document.querySelector("button")!.click();
  const text = mounted.inspection.experimental_clipboardWrites[0].text;
  expect(text.match(/```/g)).toHaveLength(2);
  expect(Math.max(...text.split("\n").map(line => stringWidth(line)))).toBeLessThanOrEqual(34);
  return text.split("\n").slice(1, -1).join("\n");
}

it("splits the eight-column example with the region repeated in every group", async () => {
  const text = await copyGrid(
    ["Регион", "Визиты", "Заказы", "Выручка, ₽", "Чек, ₽", "Рост", "Возвраты", "Конверсия"],
    ["Санкт-Петербург", "2 474", "94", "676 800", "7 200", "+8%", "2", "3,8%"],
  );
  const groups = text.split("\n\n");
  expect(groups.map(group => group.split("\n")[0].split("│").map(name => name.trim()))).toEqual([
    ["Регион", "Визиты", "Заказы"],
    ["Регион", "Выручка, ₽", "Чек, ₽"],
    ["Регион", "Рост", "Возвраты"],
    ["Регион", "Конверсия"],
  ]);
  expect(groups.every(group => group.includes("Санкт-Петербург"))).toBe(true);
});

it("keeps a 34-character row together, including the separators", async () => {
  const text = await copyGrid(["A", "B", "C"], ["a".repeat(12), "b".repeat(10), "c".repeat(10)]);
  expect(text.split("\n")).toHaveLength(3);
  expect(text.split("\n")[2]).toHaveLength(34);
});

it("wraps long words and emoji without dropping text or splitting a grapheme", async () => {
  const label = "Строка " + "я".repeat(60);
  const value = "👩‍💻".repeat(24) + "漢字";
  const text = await copyGrid(["Имя", "Текст"], [label, value]);
  const rows = text.split("\n").slice(2).map(line => line.split("│").map(cell => cell.trim()));
  expect(rows.map(row => row[0]).join("")).toBe(label.replace(" ", ""));
  expect(rows.map(row => row[1]).join("")).toBe(value);
  expect(text.match(/👩‍💻/gu)).toHaveLength(24);
});

it("wraps a single wide column without duplicating it", async () => {
  const text = await copyGrid(["Name"], ["a".repeat(35)]);
  expect(text.split("\n").slice(2)).toEqual(["a".repeat(34), "a"]);
});

it("reports a failed clipboard write", async () => {
  document.body.innerHTML = reply(orders);
  mount(false);
  const button = document.querySelector("button")!;
  button.click();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(button.dataset.status).toBe("Copy failed");
});

it("rejects nested fences without overwriting the clipboard", async () => {
  document.body.innerHTML = reply(orders.replace("Москва", "```"));
  mount();
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});

it("passes a complete table to Premium and leaves the ordinary clipboard writer alone", async () => {
  const wide = "Я".repeat(60) + "```";
  document.body.innerHTML = reply(orders.replace("Москва", wide));
  mount(true, "premium");
  document.querySelector("button")!.click();
  await Promise.resolve();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  expect(mounted.inspection.rpcCalls).toMatchObject([{ method: "copyPremium" }]);
  const input = mounted.inspection.rpcCalls[0].input as Parameters<typeof makeDocument>[0];
  const { blocks } = makeDocument(input);
  expect(blocks).toHaveLength(1);
  if (blocks[0].type !== "table") throw new Error("Expected a native table");
  const table = blocks[0].value;
  expect(table.rows).toHaveLength(5);
  expect(table.rows[0].cells.every(c => c.isHeader)).toBe(true);
  expect(table.rows[1].cells[0].blocks[0].value.runs[0].text).toBe(wide);
  expect(table.rows[1].cells[1].horizontalAlignment).toBe("right");
  expect(table.rows[4].cells[2].blocks[0].value.runs[0].text).toBe("");
});

const mdTable = "| Name | Orders |\n| --- | ---: |\n| [**A**](https://example.org) | 12 |\n| B \\| C | 4 |";

// jsdom cannot dispatch trusted clipboard events. Feed the registered
// listener the two formats bb has already written by the bubble phase.
function mountCopy(format = "standard", enabled = true, html = reply(orders)) {
  document.body.innerHTML = html;
  const listeners = vi.spyOn(window, "addEventListener");
  mount(true, format, enabled);
  const listener = listeners.mock.calls.find(([type]) => type === "copy")?.[1];
  return (markdown: string, html = orders, target: Element = document.querySelector("td")!) => {
    const data = new Map([["text/plain", markdown], ["text/html", html]]);
    if (typeof listener === "function") listener.call(window, {
      target, isTrusted: true, defaultPrevented: true,
      clipboardData: {
        getData: (key: string) => data.get(key) ?? "",
        setData: (key: string, value: string) => data.set(key, value),
        clearData: () => data.clear(),
      },
    } as unknown as ClipboardEvent);
    return data;
  };
}

it("rewrites the copy event synchronously and removes the original rich table", () => {
  const copy = mountCopy();
  const data = copy(`**Intro**\n\n${mdTable}\n\nMiddle\n\n${mdTable}\n\nEnd`);
  const grid = ["```", "Name │Orders", "─────┼──────", "A    │    12", "B | C│     4", "```"].join("\n");
  expect([...data]).toEqual([["text/plain", ["**Intro**", grid, "Middle", grid, "End"].join("\n\n")]]);
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  expect(app.messageActions).toHaveLength(0);
});

it("formats a selection copied from an open Markdown file", () => {
  const data = mountCopy("standard", true, file(orders))(`Intro\n\n${mdTable}`);
  expect([...data.keys()]).toEqual(["text/plain"]);
  expect(data.get("text/plain")).toContain("Intro\n\n```\nName │Orders");
});

it("leaves ordinary text, literal code examples and other parts of bb alone", () => {
  const copy = mountCopy();
  expect(copy("**Text**", "<b>Text</b>").get("text/html")).toBe("<b>Text</b>");
  expect(copy(mdTable, "<pre>Example</pre>").get("text/plain")).toBe(mdTable);
  expect(copy(mdTable, orders, document.body).get("text/plain")).toBe(mdTable);
});

it("leaves bb copy intact when disabled while keeping the table button", () => {
  const copy = mountCopy("standard", false);
  expect([...copy(mdTable)]).toEqual([["text/plain", mdTable], ["text/html", orders]]);
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites).toHaveLength(1);
});

it("sends mixed selections through the Premium writer only when they contain a table", () => {
  const copy = mountCopy("premium");
  copy("Only text", "<p>Only text</p>");
  expect(copy(`Intro\n\n${mdTable}\n\nEnd`).size).toBe(0);
  expect(mounted.inspection.rpcCalls).toMatchObject([{
    method: "copyPremium", input: ["Intro", { rows: [["Name", "Orders"], ["A", "12"], ["B | C", "4"]] }, "End"],
  }]);
});

it("copies Markdown text, lists and fenced examples unchanged", () => {
  const source = "**Selection**\n\n- Item\n\n```md\n" + mdTable + "\n```";
  expect(selectionParts(source)).toEqual([source]);
});

it("keeps text and tables in order in the native Premium document", () => {
  const parts = selectionParts(`Intro\n\n${mdTable}\n\n**Middle**\n\n${mdTable}\n\nEnd`);
  const native = makeDocument(parts);
  expect(native.blocks.map(block => block.type)).toEqual(["paragraph", "table", "paragraph", "table", "paragraph"]);
  expect(native.blocks[2].value).toMatchObject({ runs: [{ text: "**Middle**" }] });
});

it("keeps code that looks like a table intact beside a real table", () => {
  const code = "```markdown\n" + mdTable + "\n```";
  const parts = selectionParts(code + "\n\n" + mdTable);
  expect(parts).toHaveLength(2);
  expect(parts[0]).toBe(code);
  expect(parts[1]).toMatchObject({ rows: [["Name", "Orders"], ["A", "12"], ["B | C", "4"]] });
});

it("reports a failed Premium write without copying a different format", async () => {
  document.body.innerHTML = reply(orders);
  mount(false, "premium");
  const button = document.querySelector("button")!;
  button.click();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(button.dataset.status).toBe("Copy failed");
  expect(mounted.inspection.experimental_errorToasts).toHaveLength(1);
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});
