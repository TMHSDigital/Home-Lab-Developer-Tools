import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { sinceSchema, toDockerSince } from "../utils/since-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { containerSchema, NOTHING, sh } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  service: containerSchema().describe("Container name to get logs from"),
  lines: z
    .number()
    .int()
    .positive()
    .max(1000)
    .optional()
    .default(50)
    .describe("Number of recent log lines to return"),
  since: sinceSchema("Only show logs newer than this (e.g. 30m, 2h, 7d, or an ISO date)").optional(),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_serviceLogs",
    {
      description: "Tail recent logs from a Docker container on the Pi",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const since = args.since ? sh` --since ${toDockerSince(args.since)}` : NOTHING;
        const output = await execSSH(
          sh`docker logs --tail ${args.lines}${since} -- ${args.service} 2>&1`,
          args.node,
        );

        return {
          content: [{
            type: "text" as const,
            text: output || `No logs found for ${args.service}.`,
          }],
        };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
