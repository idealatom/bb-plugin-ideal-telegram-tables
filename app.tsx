import { useEffect } from "react";
import {
  definePluginApp, experimental_copyToClipboard as copy, experimental_showErrorToast,
  experimental_usePluginId, useRpc, useSettings,
} from "@get-bb/plugin-sdk/app";
import { readTable, selectionParts, telegramTable } from "./format";
import type { rpcContract } from "./server";
import "./app.css";

// Assistant replies and Markdown files open in the side panel.
const content = ':is([data-message-column="assistant"], [data-file-preview-scroll-container]) [data-markdown-preview]';
const selector = content + " table";
const buttonClass = "bb-telegram-table-copy";

// The table may scroll horizontally. Anchor the control to its visible edge.
function positionButton(table: HTMLTableElement) {
  const button = table.previousElementSibling;
  if (!(button instanceof HTMLButtonElement) || !button.classList.contains(buttonClass)) return;
  const scroller = table.parentElement!;
  const pane = table.closest("[data-wide-block]") ?? scroller;
  const edge = Math.min(table.getBoundingClientRect().width, scroller.clientWidth);
  const available = pane.getBoundingClientRect().right - scroller.getBoundingClientRect().left;
  const above = edge + 8 + button.offsetWidth > available;
  button.style.setProperty("--copy-edge", (above ? available : edge) + "px");
  button.toggleAttribute("data-above", above);
}

function TelegramTables() {
  const { values } = useSettings();
  const format = values?.copyFormat;
  const autoFormat = values?.autoFormatTables;
  const rpc = useRpc<typeof rpcContract>();
  const pluginId = experimental_usePluginId();

  useEffect(() => {
    if (format !== "standard" && format !== "premium") return;

    async function write(source: HTMLTableElement | DataTransfer) {
      try {
        const fromButton = source instanceof HTMLTableElement;
        const parts = fromButton ? [readTable(source)] : selectionParts(source.getData("text/plain"));
        if (!parts.some(part => typeof part !== "string")) return false;
        if (format === "premium") {
          if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) {
            throw new Error("Premium requires bb running locally on this Mac.");
          }
          if (!fromButton) source.clearData();
          await rpc.call("copyPremium", parts);
        } else {
          const text = parts.map(part => typeof part === "string" ? part : telegramTable(part)).join("\n\n");
          if (fromButton) {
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
        experimental_showErrorToast({ error, fallbackMessage: "Could not copy to the clipboard" });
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

    const timers = new Set<number>();
    const sizes = new ResizeObserver(entries => {
      for (const { target } of entries) {
        const table = target instanceof HTMLTableElement ? target : target.querySelector("table");
        if (table) positionButton(table);
      }
    });
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const previous = record.previousSibling;
        if (previous instanceof HTMLButtonElement && previous.classList.contains(buttonClass)
            && !(previous.nextElementSibling instanceof HTMLTableElement)) previous.remove();
        for (const node of record.addedNodes) {
          if (!(node instanceof Element) || !node.isConnected) continue;
          if (node.matches(selector)) decorate(node);
          node.querySelectorAll(selector).forEach(decorate);
        }
      }
    });

    function decorate(table: Element) {
      sizes.observe(table);
      sizes.observe(table.closest("[data-wide-block]") ?? table.parentElement!);
      if (table.previousElementSibling?.classList.contains(buttonClass)) return;
      const button = document.createElement("button");
      button.dataset.bbPlugin = pluginId;
      button.className = buttonClass;
      button.type = "button";
      button.ariaLabel = "Copy to Telegram";
      if (format === "premium") button.title = "Copy a native Telegram Premium table";
      button.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 3 3 10l7 3 4 8zM10 13 21 3"/></svg>`;
      button.onclick = async () => {
        const current = button.nextElementSibling;
        if (!(current instanceof HTMLTableElement) || button.dataset.status) return;
        button.style.width = button.offsetWidth + "px";
        button.dataset.status = "Copying…";
        button.dataset.status = await write(current) ? "Copied!" : "Copy failed";
        if (!button.isConnected) return;
        const timer = window.setTimeout(() => {
          delete button.dataset.status;
          button.style.removeProperty("width");
          timers.delete(timer);
        }, 1600);
        timers.add(timer);
      };
      table.before(button);
    }

    document.querySelectorAll(selector).forEach(decorate);
    observer.observe(document.body, { subtree: true, childList: true });
    if (autoFormat) window.addEventListener("copy", onCopy);
    return () => {
      window.removeEventListener("copy", onCopy);
      sizes.disconnect();
      observer.disconnect();
      timers.forEach(timer => window.clearTimeout(timer));
      document.querySelectorAll("." + buttonClass).forEach(button => button.remove());
    };
  }, [format, autoFormat, pluginId, rpc]);
  return null;
}

export default definePluginApp(app => {
  app.slots.experimental_appOverlay({ id: "ideal-telegram-tables", component: TelegramTables });
});
