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

function rightClick(target: Element) {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function openMenu(target: Element = document.querySelector("td")!) {
  expect(rightClick(target)).toBe(true);
  const items = document.querySelectorAll<HTMLButtonElement>('[role="menu"] [role="menuitem"]');
  expect(items).toHaveLength(1);
  expect(items[0].textContent?.trim()).toBe("Copy to Telegram");
  expect(document.activeElement).toBe(items[0]);
  return items[0];
}

beforeEach(() => {
  // jsdom has no layout engine. These fixtures only have visible text.
  Object.defineProperty(HTMLTableCellElement.prototype, "innerText", {
    configurable: true, get() { return this.textContent; },
  });
});

afterEach(() => {
  mounted?.lifecycle.unmount();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("does not decorate reply tables or intercept normal clicks and other context menus", () => {
  document.body.innerHTML = orders + reply(orders).replace("assistant", "user") + reply(orders);
  mount();
  const tables = document.querySelectorAll("table");
  tables[2].click();
  tables[2].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  expect(rightClick(tables[0])).toBe(false);
  expect(rightClick(tables[1])).toBe(false);
  expect(rightClick(tables[2].querySelector("a")!)).toBe(false);
  const cell = tables[2].querySelector("td")!;
  window.getSelection()!.selectAllChildren(cell);
  expect(rightClick(cell)).toBe(false);
  expect(document.querySelector("button")).toBeNull();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});

it("copies only the selected reply table, with Telegram fences and a total", () => {
  document.body.innerHTML = orders + reply(orders) + reply(orders.replace("Москва", "Самара"));
  mount();
  openMenu(document.querySelectorAll("th")[3]);
  const item = openMenu(document.querySelectorAll("strong")[2]);
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  item.click();
  expect(document.querySelector('[role="menu"]')).toBeNull();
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

it("offers a single menu for an open Markdown file and ignores unrelated previews", () => {
  mount();
  document.body.innerHTML = file(orders) + `<div data-markdown-preview>${orders}</div>`;
  expect(rightClick(document.querySelectorAll("table")[1])).toBe(false);
  openMenu().click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("Москва│   128│+15%");
});

it("reads the latest streamed cells in a newly inserted table", () => {
  mount();
  document.body.innerHTML = reply(orders);
  const item = openMenu();
  document.querySelector("td")!.textContent = "東京 🏠";
  item.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("東京 🏠│   128");
});

it("dismisses without copying and cleans up an open menu on unload", () => {
  document.body.innerHTML = reply(orders);
  mount();
  openMenu().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.querySelector('[role="menu"]')).toBeNull();
  openMenu();
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(document.querySelector('[role="menu"]')).toBeNull();
  openMenu();
  document.querySelector("table")!.parentElement!.dispatchEvent(new Event("scroll"));
  expect(document.querySelector('[role="menu"]')).toBeNull();
  openMenu();
  mounted.lifecycle.unmount();
  expect(rightClick(document.querySelector("td")!)).toBe(false);
  expect(document.querySelector('[role="menu"]')).toBeNull();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});

it("copies a replacement table in the same scroll container after streaming", () => {
  document.body.innerHTML = reply(orders);
  mount();
  const item = openMenu();
  document.querySelector("table")!.outerHTML = orders.replace("Москва", "Омск");
  item.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("Омск");
});

it.each(["table", "[data-message-column]"])("does not copy stale data after removing %s", selector => {
  document.body.innerHTML = reply(orders) + reply(orders);
  mount();
  const item = openMenu();
  document.querySelector(selector)!.remove();
  item.click();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  expect(mounted.inspection.experimental_errorToasts).toHaveLength(1);
});

it("keeps all columns and normalizes whitespace in a wide table", async () => {
  document.body.innerHTML = reply(`<table>
    <thead><tr><th>Region</th><th>Orders</th><th>Avg</th><th>YoY</th><th>Qty</th><th>CR</th></tr></thead>
    <tbody><tr><td>New\n York</td><td>10</td><td>$420</td><td>+5%</td><td>0</td><td>2.5%</td></tr></tbody>
  </table>`);
  mount();
  openMenu().click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text.split("\n")[3])
    .toBe("New York│    10│$420│+5%│  0│2.5%");
});

async function copyGrid(header: string[], values: string[]) {
  document.body.innerHTML = reply(`<table>
    <thead><tr>${header.map(text => `<th>${text}</th>`).join("")}</tr></thead>
    <tbody><tr>${values.map(text => `<td>${text}</td>`).join("")}</tr></tbody>
  </table>`);
  mount();
  openMenu().click();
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
  openMenu().click();
  await vi.waitFor(() => expect(mounted.inspection.experimental_errorToasts).toHaveLength(1));
});

it("rejects nested fences without overwriting the clipboard", async () => {
  document.body.innerHTML = reply(orders.replace("Москва", "```"));
  mount();
  openMenu().click();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  expect(mounted.inspection.experimental_errorToasts).toHaveLength(1);
});

it("passes a complete table to Premium and leaves the ordinary clipboard writer alone", async () => {
  const wide = "Я".repeat(60) + "```";
  document.body.innerHTML = reply(orders.replace("Москва", wide));
  mount(true, "premium");
  openMenu().click();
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

it("leaves bb copy intact when disabled while keeping the table context menu", () => {
  const copy = mountCopy("standard", false);
  expect([...copy(mdTable)]).toEqual([["text/plain", mdTable], ["text/html", orders]]);
  openMenu().click();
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
  openMenu().click();
  await vi.waitFor(() => expect(mounted.inspection.experimental_errorToasts).toHaveLength(1));
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});
