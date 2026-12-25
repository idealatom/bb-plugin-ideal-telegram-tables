import { useCallback, useEffect } from "react";
import {
  definePluginApp, experimental_copyToClipboard as copy, experimental_showErrorToast,
  experimental_MESSAGE_ACTION_GROUPS, experimental_usePluginId, useRpc, useSettings,
} from "@get-bb/plugin-sdk/app";
import { readTable, selectionParts, telegramTable } from "./format";
import type { rpcContract } from "./server";
import "./app.css";

const selector = '[data-message-column="assistant"] [data-markdown-preview] table';
const buttonClass = "bb-telegram-table-copy";

function useCopy() {
  const format = useSettings().values?.copyFormat;
  const rpc = useRpc<typeof rpcContract>();
  const write = useCallback(async (source: string | HTMLTableElement) => {
    try {
      const parts = typeof source === "string" ? selectionParts(source) : [readTable(source)];
      if (format === "premium" && parts.some(part => typeof part !== "string")) {
        if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) {
          throw new Error("Premium requires bb running locally on this Mac.");
        }
        await rpc.call("copyPremium", parts);
      } else {
        const text = parts.map(part => typeof part === "string" ? part : telegramTable(part)).join("\n\n");
        if (!await copy({ text })) throw new Error("Could not write to the clipboard.");
      }
      return true;
    } catch (error) {
      experimental_showErrorToast({ error, fallbackMessage: "Could not copy to the clipboard" });
      return false;
    }
  }, [format, rpc]);
  return { format, write };
}

function TelegramButtons() {
  const { format, write } = useCopy();
  const pluginId = experimental_usePluginId();

  useEffect(() => {
    if (format !== "standard" && format !== "premium") return;
    const timers = new Set<number>();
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
      if (table.previousElementSibling?.classList.contains(buttonClass)) return;
      const button = document.createElement("button");
      button.dataset.bbPlugin = pluginId;
      button.className = buttonClass + " bg-card text-foreground border-border shadow-sm";
      button.type = "button";
      button.ariaLabel = format === "premium" ? "Copy for Telegram Premium" : "Copy for Telegram";
      button.title = button.ariaLabel;
      button.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 3 3 10l7 3 4 8zM10 13 21 3"/></svg>`;
      button.onclick = async () => {
        const current = button.nextElementSibling;
        if (!(current instanceof HTMLTableElement) || button.dataset.status) return;
        button.dataset.status = "Copying…";
        button.dataset.status = await write(current) ? "Copied!" : "Copy failed";
        if (!button.isConnected) return;
        const timer = window.setTimeout(() => {
          delete button.dataset.status;
          timers.delete(timer);
        }, 1600);
        timers.add(timer);
      };
      table.before(button);
    }

    document.querySelectorAll(selector).forEach(decorate);
    observer.observe(document.body, { subtree: true, childList: true });
    return () => {
      observer.disconnect();
      timers.forEach(timer => window.clearTimeout(timer));
      document.querySelectorAll("." + buttonClass).forEach(button => button.remove());
    };
  }, [format, pluginId, write]);
  return null;
}

export default definePluginApp(app => {
  app.slots.experimental_appOverlay({ id: "telegram-tables", component: TelegramButtons });
  app.slots.messageAction({
    id: "copy-markdown", title: "Copy Markdown", icon: "Copy",
    experimental_group: experimental_MESSAGE_ACTION_GROUPS.copy,
    experimental_useData: useCopy,
    experimental_selectionItem({ data, selection }) {
      if (!data.format || !selection.markdown) return null;
      return {
        label: "Copy Markdown",
        async run({ confirm }) {
          if (await data.write(selection.markdown)) confirm();
        },
      };
    },
  });
});
