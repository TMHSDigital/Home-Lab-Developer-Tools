import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { nodeParam } from "../utils/node-param.js";
import { backupRepo } from "../utils/config.js";
import { resticCommand, resticErrorResponse } from "../utils/restic.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { sh, type ShellCommand } from "../utils/shell.js";

/** Docker volume names: [a-zA-Z0-9][a-zA-Z0-9_.-]* */
const VOLUME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const inputSchema = {
  ...nodeParam,
  volume: z
    .string()
    .regex(VOLUME_RE, "Docker volume names start with a letter or digit and contain only letters, digits, '_', '.' and '-'")
    .describe("Docker volume name to back up"),
  ...confirmParam,
};

/**
 * Resolve the volume's mountpoint on the node (it follows a relocated Docker
 * data-root and reports a missing volume by name), then back that path up.
 */
export function volumeCommand(volume: string, node?: string): ShellCommand {
  const backup = resticCommand(sh`backup --tag docker-volume --tag ${volume} -- "$dir" 2>&1`, node);
  return sh`dir=$(docker volume inspect -f '{{.Mountpoint}}' -- ${volume} 2>/dev/null) || { printf 'No such Docker volume: %s\\n' ${volume} >&2; exit 1; }; ${backup}`;
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_volumeBackup",
    {
      description: "Back up a specific Docker volume to the restic repository",
      inputSchema,
      annotations: destructive(false),
    },
    async (args) => {
      if (!args.confirm) {
        return confirmCancelled("Volume backup", { node: args.node, commands: () => [volumeCommand(args.volume, args.node)] });
      }

      try {

        const output = await execSSH(
          volumeCommand(args.volume, args.node),
          args.node,
          { timeoutMs: TIMEOUTS.backup },
        );

        return { content: [{ type: "text" as const, text: output }] };
      } catch (error) {
        return resticErrorResponse(error, backupRepo(args.node));
      }
    },
  );
}
