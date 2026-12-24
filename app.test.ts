// @vitest-environment jsdom
import { loadPluginApp, mountPluginContentScripts } from "@get-bb/plugin-sdk/testing/app";
import stringWidth from "string-width";
import { afterEach, beforeEach, expect, it } from "vitest";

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

beforeEach(() => {
  // jsdom has no layout engine. These fixtures only have visible text.
  Object.defineProperty(HTMLTableCellElement.prototype, "innerText", {
    configurable: true, get() { return this.textContent; },
  });
});

afterEach(async () => {
  await mounted.lifecycle.dispose();
  document.body.replaceChildren();
});

it("copies only the selected reply table, with Telegram fences and a total", async () => {
  document.body.innerHTML = orders + reply(orders) + reply(orders.replace("Москва", "Самара"));
  await mount();
  const buttons = document.querySelectorAll("button");
  expect(buttons).toHaveLength(2);
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
  buttons[1].click();
  await Promise.resolve();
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

it("reads the latest streamed cells and cleans up on unload", async () => {
  await mount();
  document.body.innerHTML = reply(orders);
  await Promise.resolve();
  document.querySelector("td")!.textContent = "東京 🏠";
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text).toContain("東京 🏠 │    128");
  await mounted.lifecycle.dispose();
  document.body.insertAdjacentHTML("beforeend", reply(orders));
  await Promise.resolve();
  expect(document.querySelector("button")).toBeNull();
});

it("copies a replacement table in the same scroll container after streaming", async () => {
  document.body.innerHTML = reply(orders);
  await mount();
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
  await mount();
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites[0].text.split("\n")[3])
    .toBe("New York │     10 │ $420 │ +5% │   0 │ 2.5%");
});

async function copyGrid(header: string[], values: string[]) {
  document.body.innerHTML = reply(`<table>
    <thead><tr>${header.map(text => `<th>${text}</th>`).join("")}</tr></thead>
    <tbody><tr>${values.map(text => `<td>${text}</td>`).join("")}</tr></tbody>
  </table>`);
  await mount();
  document.querySelector("button")!.click();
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
  const button = document.querySelector("button")!;
  button.click();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(button.dataset.status).toBe("Copy failed");
});

it("rejects nested fences without overwriting the clipboard", async () => {
  document.body.innerHTML = reply(orders.replace("Москва", "```"));
  await mount();
  document.querySelector("button")!.click();
  expect(mounted.inspection.experimental_clipboardWrites).toEqual([]);
});
