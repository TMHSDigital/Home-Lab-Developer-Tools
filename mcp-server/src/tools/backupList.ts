import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { resticCommand, resticErrorResponse } from "../utils/restic.js";
import { nodeParam } from "../utils/node-param.js";
import { backupRepo } from "../utils/config.js";
import { completeJson } from "../utils/json-output.js";
import { READ_ONLY } from "../utils/annotations.js";
import { summarizeSnapshots } from "../utils/snapshots.js";

const inputSchema = {
  ...nodeParam,
  path: z.string().optional().describe("Filter snapshots containing this path"),
  tag: z.string().optional().describe("Filter snapshots by tag"),
  host: z.string().optional().describe("Filter snapshots by hostname"),
  count: z
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .default(20)
    .describe("Maximum number of snapshots to return, newest first (default 20, max 200)"),
};

export { summarizeSnapshots };

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_backupList",
    {
      description: "List restic backup snapshots (newest first, compact) with optional filtering by path, tag, or host",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      let repo = "";
      try {
        repo = backupRepo(args.node);
        const flags: string[] = [];
        if (args.path) flags.push(`--path '${args.path}'`);
        if (args.tag) flags.push(`--tag '${args.tag}'`);
        if (args.host) flags.push(`--host '${args.host}'`);
        const extra = flags.length > 0 ? " " + flags.join(" ") : "";
        const output = await execSSH(
          resticCommand(`snapshots${extra} --json`, args.node),
          args.node,
        );

        const text = summarizeSnapshots(completeJson(output), args.count ?? 20);
        return { content: [{ type: "text" as const, text }] };
      } catch (error) {
        return resticErrorResponse(error, repo);
      }
    },
  );
}
