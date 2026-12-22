import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { buildComposeCommand, buildStackCommand } from "../utils/compose.js";
import { destructive } from "../utils/annotations.js";
import { NOTHING, sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  stacks: z
    .array(z.string())
    .optional()
    .describe("Specific compose files whose services to stop and remove. Omit to bring the whole project down."),
  removeVolumes: z
    .boolean()
    .optional()
    .default(false)
    .describe("Also remove named volumes declared in the compose files (only without stacks)"),
  ...confirmParam,
};

function downCommand(args: { node?: string; stacks?: string[]; removeVolumes?: boolean }): ShellCommand {
  const subset = !!args.stacks && args.stacks.length > 0;
  if (subset && args.removeVolumes) {
    throw new Error(
      "removeVolumes is only supported when stopping all stacks: named volumes belong " +
        "to the whole Compose project. Omit stacks, or remove the volume explicitly.",
    );
  }
  const volFlag = args.removeVolumes ? sh` -v` : NOTHING;
  // `down` with a subset of files would also stop base services and treat
  // other stacks as orphans; stop and remove only this stack's services.
  return subset
    ? buildStackCommand([sh`stop $services 2>&1`, sh`rm -f $services 2>&1`], args.stacks!, args.node)
    : buildComposeCommand(sh`down${volFlag} 2>&1`, args.node);
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_composeDown",
    {
      description: "Stop Docker Compose stacks on the Pi",
      inputSchema,
      annotations: destructive(true),
    },
    async (args) => {
      if (!args.confirm) {
        return confirmCancelled("Compose down", { node: args.node, commands: () => [downCommand(args)] });
      }

      try {
        const output = await execSSH(
          downCommand(args),
          args.node,
          { timeoutMs: TIMEOUTS.medium },
        );

        return { content: [{ type: "text" as const, text: output }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
