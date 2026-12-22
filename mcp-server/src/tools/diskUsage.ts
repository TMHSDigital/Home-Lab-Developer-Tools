import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { fanOut, nodeOrAllParam } from "../utils/fan-out.js";
import { sectionScript } from "../utils/section-script.js";
import { READ_ONLY } from "../utils/annotations.js";
import { nodePathSchema, pathWord, sh } from "../utils/shell.js";

const inputSchema = {
  ...nodeOrAllParam,
  path: nodePathSchema()
    .optional()
    .default("/")
    .describe("Path to check disk usage for (default: /)"),
  depth: z
    .number()
    .int()
    .positive()
    .optional()
    .default(1)
    .describe("Directory depth for breakdown (default: 1)"),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_diskUsage",
    {
      description: "Get detailed disk usage breakdown on the Pi",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (input) =>
      fanOut(input.node, async (node) => {
        const args = { ...input, node };
        try {
          const output = await execSSH(sectionScript([
            // df exits 1 when any mount is unreadable but still lists the rest.
            ["Filesystem", sh`df -h`],
            [
              `Directory Usage (${args.path}, depth ${args.depth})`,
              // -x: stay on one filesystem (skip /proc, overlay and network mounts)
              sh`sudo du -x -h --max-depth=${args.depth} -- ${pathWord(args.path)} 2>/dev/null | sort -rh | head -20`,
            ],
            [
              "Docker Disk Usage",
              sh`if command -v docker >/dev/null 2>&1; then docker system df; else echo 'Docker not installed'; fi`,
            ],
          ]), args.node, { timeoutMs: TIMEOUTS.medium });

          return { content: [{ type: "text" as const, text: output }] };
        } catch (error) {
          return errorResponse(error);
        }
      }),
  );
}
