import { defineRpcContract, experimental_PluginRpcRefusal, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { writePremium } from "./premium";

const table = z.object({
  rows: z.array(z.array(z.string()).min(1).max(20)).min(1).max(500),
  columns: z.array(z.object({ width: z.number().int().positive(), right: z.boolean() })).min(1).max(20),
}).refine(({ rows, columns }) => rows.every(row => row.length === columns.length),
  "All rows must have the same number of cells.");

export const rpcContract = defineRpcContract({
  copyPremium: {
    input: z.array(z.union([z.string(), table])).min(1),
    output: z.null(),
  },
});

export default function telegramTables(bb: BbPluginApi) {
  const settings = bb.settings.define({
    autoFormatTables: {
      type: "boolean",
      label: "Format tables on copy",
      description: "Use the Telegram format when you copy a selection with a table from an assistant reply or an open Markdown file (⌘C or Ctrl+C).",
      default: true,
    },
    copyFormat: {
      type: "select",
      label: "Copy format",
      options: ["standard", "premium"],
      experimental_optionLabels: {
        standard: "Standard · Code block",
        premium: "Premium · Native table (Mac)",
      },
      default: "standard",
      description: "Standard works with a free account. Premium requires Telegram for macOS and bb running locally on the same Mac.",
    },
  });

  bb.rpc.register(rpcContract, {
    async copyPremium(parts, { experimental_signal }) {
      if ((await settings.get()).copyFormat !== "premium" || process.platform !== "darwin") {
        throw new experimental_PluginRpcRefusal({
          code: "forbidden", message: "Enable Premium on a Mac running bb locally.",
        });
      }
      await writePremium(parts, experimental_signal);
      return null;
    },
  });
}
