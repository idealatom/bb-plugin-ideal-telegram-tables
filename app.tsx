import { definePluginApp, experimental_copyToClipboard as copy } from "@get-bb/plugin-sdk/app";
import { telegramTable } from "./format";
import "./app.css";

const tableSelector = '[data-message-column="assistant"] [data-markdown-preview] table';
const buttonClass = "bb-telegram-table-copy";
const label = "Copy for Telegram";

export default definePluginApp(app => {
  app.contentScripts.register({
    id: "telegram-tables",
    mount({ signal, pluginId }) {
      const timers = new Set<number>();

      function decorate(table: HTMLTableElement) {
        if (table.previousElementSibling?.classList.contains(buttonClass)) return;
        const button = document.createElement("button");
        button.dataset.bbPlugin = pluginId;
        button.className = buttonClass + " bg-card text-foreground border-border shadow-sm";
        button.type = "button";
        button.title = button.ariaLabel = label;
        button.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 3 3 10l7 3 4 8zM10 13 21 3"/>
          </svg>`;
        button.onclick = async () => {
          // bb can replace the entire table while streaming into the same wrapper.
          const current = button.nextElementSibling;
          if (button.dataset.status || !(current instanceof HTMLTableElement)) return;
          try {
            const ok = await copy({ text: telegramTable(current) });
            if (!ok) throw new Error("Could not write to the clipboard.");
            button.dataset.status = "Copied!";
          } catch (error) {
            button.dataset.status = "Copy failed";
            button.title = String(error);
          }
          if (signal.aborted) return;
          const timer = window.setTimeout(() => {
            delete button.dataset.status;
            button.title = label;
            timers.delete(timer);
          }, 1600);
          timers.add(timer);
        };
        table.before(button);
      }

      document.querySelectorAll<HTMLTableElement>(tableSelector).forEach(decorate);
      const observer = new MutationObserver(records => {
        for (const record of records) {
          const previous = record.previousSibling;
          if (previous instanceof HTMLButtonElement && previous.classList.contains(buttonClass)
              && !(previous.nextElementSibling instanceof HTMLTableElement)) previous.remove();
          for (const node of record.addedNodes) {
            if (!(node instanceof Element) || !node.isConnected) continue;
            if (node instanceof HTMLTableElement && node.matches(tableSelector)) decorate(node);
            node.querySelectorAll<HTMLTableElement>(tableSelector).forEach(decorate);
          }
        }
      });
      observer.observe(document.body, { subtree: true, childList: true });
      return () => {
        observer.disconnect();
        timers.forEach(timer => window.clearTimeout(timer));
        document.querySelectorAll("." + buttonClass).forEach(button => button.remove());
      };
    },
  });
});
