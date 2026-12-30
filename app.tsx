import { useEffect } from "react";
import {
  definePluginApp, experimental_copyToClipboard as copy, experimental_showErrorToast,
  experimental_usePluginId, useRpc, useSettings,
} from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { readTable, selectionParts, telegramTable } from "./format";
import type { rpcContract } from "./server";
import "./app.css";

// Assistant replies and Markdown files open in the side panel.
const content = ':is([data-message-column="assistant"], [data-file-preview-scroll-container]) [data-markdown-preview]';
const selector = content + " table";

function contextTable(event: MouseEvent) {
  const target = event.target;
  if (event.defaultPrevented || !(target instanceof Element)) return;
  const table = target.closest<HTMLTableElement>(selector);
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

function TelegramTables() {
  const { values } = useSettings();
  const format = values?.copyFormat;
  const autoFormat = values?.autoFormatTables;
  const rpc = useRpc<typeof rpcContract>();
  const pluginId = experimental_usePluginId();

  useEffect(() => {
    if (format !== "standard" && format !== "premium") return;

    let disposed = false;
    let menu: AbortController | undefined;

    async function write(source: HTMLTableElement | DataTransfer) {
      try {
        const fromTable = source instanceof HTMLTableElement;
        const parts = fromTable ? [readTable(source)] : selectionParts(source.getData("text/plain"));
        if (!parts.some(part => typeof part !== "string")) return false;
        if (format === "premium") {
          if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) {
            throw new Error("Premium requires bb running locally on this Mac.");
          }
          if (!fromTable) source.clearData();
          await rpc.call("copyPremium", parts);
        } else {
          const text = parts.map(part => typeof part === "string" ? part : telegramTable(part)).join("\n\n");
          if (fromTable) {
            if (!await copy({ text })) throw new Error("Could not write to the clipboard.");
          } else {
            // A copy event is writable only synchronously. Drop the original
            // HTML so rich-text clients don't paste the unformatted table.
            source.clearData();
            source.setData("text/plain", text);
          }
        }
        return true;
      } catch (error) {
        if (!disposed) experimental_showErrorToast({ error, fallbackMessage: "Could not copy to the clipboard" });
        return false;
      }
    }

    // bb has already put the selected Markdown and HTML into the event
    // when it bubbles to window. Never read the system clipboard.
    function onCopy(event: ClipboardEvent) {
      if (!event.isTrusted || !event.defaultPrevented || !event.clipboardData) return;
      if (!(event.target instanceof Element) || !event.target.closest(content)) return;
      if (!event.clipboardData.getData("text/html").includes("<table")) return;
      void write(event.clipboardData);
    }

    function onContextMenu(event: MouseEvent) {
      menu?.abort();
      const table = contextTable(event);
      if (!table) return;
      event.preventDefault();

      // bb can replace the table in the same Markdown block while streaming.
      const block = table.closest("[data-wide-block]");
      menu = showMenu(event, pluginId, async () => {
        const current = table.isConnected ? table : block?.querySelector("table");
        if (!current?.isConnected || !current.matches(selector)) {
          experimental_showErrorToast({
            error: new Error("The table is no longer available."),
            fallbackMessage: "Could not copy to the clipboard",
          });
          return;
        }
        if (await write(current) && !disposed) toast.success("Table copied for Telegram");
      });
    }

    document.addEventListener("contextmenu", onContextMenu);
    if (autoFormat) window.addEventListener("copy", onCopy);
    return () => {
      disposed = true;
      menu?.abort();
      document.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("copy", onCopy);
    };
  }, [format, autoFormat, pluginId, rpc]);
  return null;
}

export default definePluginApp(app => {
  app.slots.experimental_appOverlay({ id: "ideal-telegram-tables", component: TelegramTables });
});
