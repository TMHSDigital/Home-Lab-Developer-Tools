import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { sinceSchema, toDockerSince } from "../utils/since-param.js";
import { NOTHING, sh, type ShellCommand } from "../utils/shell.js";

/**
 * What can be pruned. Volumes are deliberately absent: they hold service
 * data, and removing them belongs to a deliberate, backed-up step.
 */
const TARGETS = {
  dangling: sh`docker image prune -f`,
  images: sh`docker image prune -a -f`,
  containers: sh`docker container prune -f`,
  buildCache: sh`docker builder prune -f`,
  networks: sh`docker network prune -f`,
} as const;

type Target = keyof typeof TARGETS;

const inputSchema = {
  ...nodeParam,
  targets: z
    .array(z.enum(Object.keys(TARGETS) as [Target, ...Target[]]))
    .min(1)
    .optional()
    .default(["dangling"])
    .describe(
      "What to remove: dangling (untagged image layers, the default), images (every image no container uses), " +
        "containers (stopped containers), buildCache, networks (unused). Volumes are never pruned by this tool",
    ),
  until: sinceSchema("Only remove items created before this long ago or this date (e.g. 7d, 2026-11-01)")
    .optional(),
  ...confirmParam,
};

export function buildPruneCommands(targets: Target[], until?: string): ShellCommand[] {
  const filter = until ? sh` --filter ${`until=${toDockerSince(until)}`}` : NOTHING;
  return [...new Set(targets)].map((t) => sh`${TARGETS[t]}${filter} 2>&1`);
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_dockerPrune",
    {
      description:
        "Reclaim disk space from Docker: dangling or unused images, stopped containers, build cache and unused networks. " +
        "Never prunes volumes. Requires confirm=true; with confirm=false it previews the commands",
      inputSchema,
      annotations: destructive(true),
    },
    async (args) => {
      const targets = (args.targets ?? ["dangling"]) as Target[];
      if (!args.confirm) {
        return confirmCancelled("Docker prune", {
          node: args.node,
          commands: () => buildPruneCommands(targets, args.until),
          note: "Call homelab_diskUsage first to see Docker's reclaimable space (docker system df).",
        });
      }
      try {
        const sections: string[] = [];
        for (const cmd of buildPruneCommands(targets, args.until)) {
          const out = await execSSH(cmd, args.node, { timeoutMs: TIMEOUTS.medium });
          const reclaimed = out.match(/Total reclaimed space:.*$/m)?.[0] ?? "Nothing to remove.";
          sections.push(`${String(cmd).replace(/ 2>&1$/, "")}\n  ${reclaimed}`);
        }
        return { content: [{ type: "text" as const, text: sections.join("\n") }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
