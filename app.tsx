import {
  definePluginApp,
  experimental_copyToClipboard as copy,
  experimental_showErrorToast as showErrorToast,
} from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { telegramTable } from "./format";
import "./app.css";

const tableSelector = '[data-message-column="assistant"] [data-markdown-preview] table';

function replyTable(event: MouseEvent) {
  const target = event.target;
  if (event.defaultPrevented || !(target instanceof Element)) return;
  const table = target.closest<HTMLTableElement>(tableSelector);
  if (!table || target.closest("a, button, input, textarea, select, [contenteditable]")) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(target)) return;
  return table;
}

function showMenu(event: MouseEvent, pluginId: string, onCopy: () => void) {
  const menu = document.createElement("div");
  menu.dataset.bbPlugin = pluginId;
  menu.className = "bb-telegram-table-menu bg-popover text-popover-foreground shadow-md";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Table actions");
  menu.innerHTML = `
    <button type="button" role="menuitem">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 3 3 10l7 3 4 8zM10 13 21 3"/>
      </svg>
      Copy to Telegram
    </button>`;
  const item = menu.querySelector("button")!;
  const previous = document.activeElement;
  document.body.append(menu);
  const margin = 4;
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = Math.max(margin, Math.min(event.clientX + margin, innerWidth - width - margin)) + "px";
  menu.style.top = Math.max(margin, Math.min(event.clientY + margin, innerHeight - height - margin)) + "px";
  item.focus({ preventScroll: true });

  const controller = new AbortController();
  const { signal } = controller;
  const options = { signal, capture: true };
  const close = () => controller.abort();
  signal.addEventListener("abort", () => menu.remove(), { once: true });
  document.addEventListener("pointerdown", e => {
    if (!e.composedPath().includes(menu)) close();
  }, options);
  document.addEventListener("scroll", close, options);
  window.addEventListener("resize", close, options);
  window.addEventListener("blur", close, { signal });
  item.addEventListener("blur", close, options);
  item.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    close();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }, options);
  item.addEventListener("click", () => {
    close();
    onCopy();
  }, options);
  return controller;
}

export default definePluginApp(app => {
  app.contentScripts.register({
    id: "telegram-tables",
    mount({ signal, pluginId }) {
      let menu: AbortController | undefined;

      function onContextMenu(event: MouseEvent) {
        menu?.abort();
        const table = replyTable(event);
        if (!table) return;
        event.preventDefault();

        // bb can replace the table in the same Markdown block while streaming.
        const block = table.closest("[data-wide-block]");
        menu = showMenu(event, pluginId, async () => {
          try {
            const current = table.isConnected ? table : block?.querySelector("table");
            if (!current?.isConnected || !current.matches(tableSelector)) {
              throw new Error("The table is no longer available.");
            }
            const ok = await copy({ text: telegramTable(current) });
            if (!ok) throw new Error("Could not write to the clipboard.");
            if (!signal.aborted) toast.success("Table copied for Telegram");
          } catch (error) {
            if (!signal.aborted) showErrorToast({ error, fallbackMessage: "Copy failed" });
          }
        });
      }

      document.addEventListener("contextmenu", onContextMenu);
      return () => {
        document.removeEventListener("contextmenu", onContextMenu);
        menu?.abort();
      };
    },
  });
});
