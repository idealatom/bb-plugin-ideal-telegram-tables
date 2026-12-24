// @vitest-environment jsdom
import { loadPluginApp, mountPluginContentScripts } from "@get-bb/plugin-sdk/testing/app";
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
