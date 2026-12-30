// @vitest-environment jsdom
import { loadPluginApp, mountPluginContentScripts } from "@get-bb/plugin-sdk/testing/app";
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

const app = await loadPluginApp(() => import("./app"));
let mounted: Awaited<ReturnType<typeof mountPluginContentScripts>>;
async function mount(success = true) {
  mounted = await mountPluginContentScripts(app, {
    pluginId: "telegram-tables",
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

afterEach(async () => {
  await mounted.lifecycle.dispose();
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

it("does not decorate reply tables or intercept normal clicks and other context menus", async () => {
  document.body.innerHTML = orders + reply(orders).replace("assistant", "user") + reply(orders);
  await mount();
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

it("copies only the selected reply table, with Telegram fences and a total", async () => {
  document.body.innerHTML = orders + reply(orders) + reply(orders.replace("Москва", "Самара"));
  await mount();
  openMenu(document.querySelectorAll("th")[3]);
  const item = openMenu(document.querySelectorAll("strong")[2]);
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  item.click();
  expect(document.querySelector('[role="menu"]')).toBeNull();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([{ text: [
    "```",
    "Город  │ Заказы │ Рост",
    "───────┼────────┼─────",
    "Самара │    128 │ +15%",
    "Питер  │     94 │  +8%",
    "Казань │     37 │  −3%",
    "───────┼────────┼─────",
    "Итого  │    259 │",
    "```",
  ].join("\n") }]);
  expect(document.querySelectorAll("a")).toHaveLength(3);
});

it("reads the latest streamed cells in a newly inserted table", async () => {
  await mount();
  document.body.innerHTML = reply(orders);
  const item = openMenu();
  document.querySelector("td")!.textContent = "東京 🏠";
  item.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("東京 🏠 │    128");
});

it("dismisses without copying and cleans up an open menu on unload", async () => {
  document.body.innerHTML = reply(orders);
  await mount();
  openMenu().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.querySelector('[role="menu"]')).toBeNull();
  openMenu();
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(document.querySelector('[role="menu"]')).toBeNull();
  openMenu();
  document.querySelector("table")!.parentElement!.dispatchEvent(new Event("scroll"));
  expect(document.querySelector('[role="menu"]')).toBeNull();
  openMenu();
  await mounted.lifecycle.dispose();
  expect(rightClick(document.querySelector("td")!)).toBe(false);
  expect(document.querySelector('[role="menu"]')).toBeNull();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});

it("copies a replacement table in the same scroll container after streaming", async () => {
  document.body.innerHTML = reply(orders);
  await mount();
  const item = openMenu();
  document.querySelector("table")!.outerHTML = orders.replace("Москва", "Омск");
  item.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("Омск");
});

it.each(["table", "[data-message-column]"])("does not copy stale data after removing %s", async selector => {
  document.body.innerHTML = reply(orders) + reply(orders);
  await mount();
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
  await mount();
  openMenu().click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text.split("\n")[3])
    .toBe("New York │     10 │ $420 │ +5% │   0 │ 2.5%");
});

async function copyGrid(header: string[], values: string[]) {
  document.body.innerHTML = reply(`<table>
    <thead><tr>${header.map(text => `<th>${text}</th>`).join("")}</tr></thead>
    <tbody><tr>${values.map(text => `<td>${text}</td>`).join("")}</tr></tbody>
  </table>`);
  await mount();
  openMenu().click();
  const text = mounted.inspection.experimental_clipboardWrites[0].text;
  expect(text.match(/```/g)).toHaveLength(2);
  expect(Math.max(...text.split("\n").map(line => stringWidth(line)))).toBeLessThanOrEqual(50);
  return text.split("\n").slice(1, -1).join("\n");
}

it("splits the eight-column example with the region repeated in every group", async () => {
  const text = await copyGrid(
    ["Регион", "Визиты", "Заказы", "Выручка, ₽", "Чек, ₽", "Рост", "Возвраты", "Конверсия"],
    ["Санкт-Петербург", "2 474", "94", "676 800", "7 200", "+8%", "2", "3,8%"],
  );
  const groups = text.split("\n\n");
  expect(groups.map(group => group.split("\n")[0].split("│").map(name => name.trim()))).toEqual([
    ["Регион", "Визиты", "Заказы", "Выручка, ₽"],
    ["Регион", "Чек, ₽", "Рост", "Возвраты"],
    ["Регион", "Конверсия"],
  ]);
  expect(groups.every(group => group.includes("Санкт-Петербург"))).toBe(true);
});

it("keeps a 50-character row together, including the separators", async () => {
  const text = await copyGrid(["A", "B", "C"], ["a".repeat(14), "b".repeat(15), "c".repeat(15)]);
  expect(text.split("\n")).toHaveLength(3);
  expect(text.split("\n")[2]).toHaveLength(50);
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
  const text = await copyGrid(["Name"], ["a".repeat(51)]);
  expect(text.split("\n").slice(2)).toEqual(["a".repeat(50), "a"]);
});

it("reports a failed clipboard write", async () => {
  document.body.innerHTML = reply(orders);
  await mount(false);
  openMenu().click();
  await vi.waitFor(() => expect(mounted.inspection.experimental_errorToasts).toMatchObject([
    { fallbackMessage: "Copy failed" },
  ]));
});

it("rejects nested fences without overwriting the clipboard", async () => {
  document.body.innerHTML = reply(orders.replace("Москва", "```"));
  await mount();
  openMenu().click();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  expect(mounted.inspection.experimental_errorToasts).toHaveLength(1);
});
