import { z } from "zod";
import { assertCommandSafe, getNodeConfig } from "./ssh-api.js";
import type { ShellCommand } from "./shell.js";

export const confirmParam = {
  confirm: z
    .boolean()
    .describe("Safety gate. Must be true to proceed; when false, the tool returns a preview of what it would run."),
};

/**
 * What a confirm-gated tool would run, shown when it is called without confirm.
 * Commands carry no credentials, so the text is shown whole: whoever approves
 * it must see everything that would run. tool-registry.ts still hides
 * configured credentials in it, as in every result.
 */
export interface ConfirmPreview {
  node?: string;
  /** Built lazily so invalid arguments are reported in the preview. */
  commands: () => ShellCommand[];
  /** Extra steps the commands alone do not show (pre-checks, follow-ups). */
  note?: string;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function renderPreview(preview: ConfirmPreview): string {
  const lines = ["Preview (nothing was run):"];
  try {
    const cfg = getNodeConfig(preview.node);
    const port = cfg.port && cfg.port !== 22 ? `:${cfg.port}` : "";
    lines.push(`Node: ${preview.node || "default"} (${cfg.username}@${cfg.host}${port})`);
    const commands = preview.commands();
    lines.push(commands.length > 1 ? "Commands:" : "Command:");
    for (const built of commands) {
      const command = String(built);
      lines.push(`  ${built.describe()}`);
      try {
        assertCommandSafe(command);
      } catch (error) {
        lines.push(`  -> would be blocked: ${message(error)}`);
      }
    }
  } catch (error) {
    lines.push(`Preview unavailable: ${message(error)}`);
  }
  if (preview.note) lines.push(preview.note);
  return lines.join("\n");
}

export function confirmCancelled(
  action: string,
  preview?: ConfirmPreview,
): {
  content: { type: "text"; text: string }[];
} {
  let text = `${action} cancelled. Set confirm=true to proceed.`;
  if (preview) text += `\n\n${renderPreview(preview)}`;
  return {
    content: [{
      type: "text" as const,
      text,
    }],
  };
}
