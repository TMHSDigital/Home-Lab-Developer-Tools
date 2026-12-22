import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { buildComposeCommand, buildServiceCommand, buildStackCommand, SERVICE_NAME_RE } from "../utils/compose.js";
import { destructive } from "../utils/annotations.js";
import { sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  stacks: z
    .array(z.string())
    .optional()
    .describe(
      "Specific compose files to start (e.g. ['compose.monitoring.yml']). Only the services they define are started; " +
        "other stacks are left as they are. " +
        "Omit for all (HOMELAB_COMPOSE_FILES, or every compose*.yml found in HOMELAB_COMPOSE_DIR).",
    ),
  services: z
    .array(z.string().regex(SERVICE_NAME_RE, "Use a compose service name (letters, digits, '.', '_', '-')"))
    .min(1)
    .optional()
    .describe("Specific compose services to start or recreate (e.g. ['grafana']); others are left alone. Takes the place of stacks"),
  ...confirmParam,
};

function upCommand(stacks: string[] | undefined, node?: string, services?: string[]): ShellCommand {
  if (services && services.length > 0) {
    if (stacks && stacks.length > 0) throw new Error("Give stacks or services, not both.");
    return buildServiceCommand([sh`up -d $services 2>&1`], services, node);
  }
  // Orphan removal is only safe when the whole project is brought up.
  return stacks && stacks.length > 0
    ? buildStackCommand([sh`up -d $services 2>&1`], stacks, node)
    : buildComposeCommand(sh`up -d --remove-orphans 2>&1`, node);
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_composeUp",
    {
      description: "Start Docker Compose stacks, or recreate single services, on the Pi",
      inputSchema,
      annotations: destructive(true),
    },
    async (args) => {
      if (args.stacks?.length && args.services?.length) {
        return errorResponse(new Error("Give stacks or services, not both."));
      }
      if (!args.confirm) {
        return confirmCancelled("Compose up", { node: args.node, commands: () => [upCommand(args.stacks, args.node, args.services)] });
      }

      try {
        const output = await execSSH(
          upCommand(args.stacks, args.node, args.services),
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
