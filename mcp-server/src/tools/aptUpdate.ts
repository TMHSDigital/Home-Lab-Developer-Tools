import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  upgrade: z
    .boolean()
    .optional()
    .default(false)
    .describe("Also run apt upgrade after update (default: false, just lists upgradable). Requires confirm=true"),
  confirm: z
    .boolean()
    .optional()
    .describe("Safety gate. Must be true when upgrade is true; not needed to only list updates."),
};

function aptCommand(upgrade: boolean): ShellCommand {
  const list = sh`sudo apt-get update -qq 2>&1 && apt list --upgradable 2>/dev/null`;
  if (!upgrade) return list;
  // Non-interactive so a conffile prompt cannot block on stdin.
  return sh`${list} && sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold 2>&1`;
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_aptUpdate",
    {
      description: "Run apt update on the Pi and list upgradable packages; optionally upgrade (requires confirm=true)",
      inputSchema,
      annotations: destructive(false),
    },
    async (args) => {
      if (args.upgrade && args.confirm !== true) {
        // Upgrading changes system state (packages, services, possibly the
        // kernel), so it uses the same confirm gate as other mutating tools.
        return confirmCancelled("Package upgrade", { node: args.node, commands: () => [aptCommand(true)] });
      }

      try {
        const output = await execSSH(aptCommand(!!args.upgrade), args.node, {
          timeoutMs: args.upgrade ? TIMEOUTS.long : TIMEOUTS.medium,
        });

        return { content: [{ type: "text" as const, text: output }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
