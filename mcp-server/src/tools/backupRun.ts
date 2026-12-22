import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { requiredPathSetting } from "../utils/path-setting.js";
import { sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  ...confirmParam,
};

export const DEFAULT_BACKUP_SCRIPT = "/opt/backup/backup.sh";

/** Backup script for a node (HOMELAB_BACKUP_SCRIPT, per-node overridable). */
export function backupScript(node?: string): string {
  return requiredPathSetting(node, "HOMELAB_BACKUP_SCRIPT", DEFAULT_BACKUP_SCRIPT);
}

// Check for the script separately so "not found" is only reported when it is
// actually missing. A failing backup exits non-zero and surfaces as an error
// with the tail of its output.
export function backupCommand(node?: string): ShellCommand {
  const script = backupScript(node);
  const missing = `Backup script not found or not executable at ${script}. Set HOMELAB_BACKUP_SCRIPT.`;
  return sh`if ! sudo test -x ${script}; then echo ${missing} >&2; exit 127; fi; out=$(sudo ${script} 2>&1); rc=$?; if [ "$rc" -ne 0 ]; then printf '%s\\n' "$out" | tail -40 >&2; exit "$rc"; fi; printf '%s\\n' "$out"`;
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_backupRun",
    {
      description: "Trigger a restic backup on the Pi by running its backup script (HOMELAB_BACKUP_SCRIPT)",
      inputSchema,
      annotations: destructive(false),
    },
    async (args) => {
      if (!args.confirm) {
        return confirmCancelled("Backup", { node: args.node, commands: () => [backupCommand(args.node)] });
      }

      try {
        const output = await execSSH(backupCommand(args.node), args.node, { timeoutMs: TIMEOUTS.backup });

        return { content: [{ type: "text" as const, text: output }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
