import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { exactNameFilter } from "../utils/container-filter.js";
import { containerSchema as containerName, sh } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  service: containerName().describe("Container name to restart"),
  ...confirmParam,
};

const containerSchema = z.object({
  Names: z.string(),
  State: z.string(),
  Status: z.string(),
});

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_serviceRestart",
    {
      description: "Restart a Docker container on the Pi",
      inputSchema,
      annotations: destructive(false),
    },
    async (args) => {
      if (!args.confirm) {
        return confirmCancelled("Restart", {
          node: args.node,
          commands: () => [sh`docker restart -- ${args.service}`],
          note: "Afterwards it reports the container's status.",
        });
      }

      try {
        await execSSH(sh`docker restart -- ${args.service}`, args.node);
        // -a keeps a container that exited right after starting in the list.
        const ps = await execSSH(
          sh`docker ps -a ${exactNameFilter(args.service)} --format '{{json .}}'`,
          args.node,
        );
        const line = ps.trim().split("\n")[0];
        const container = line ? containerSchema.parse(JSON.parse(line)) : undefined;

        if (!container) {
          return {
            content: [{
              type: "text" as const,
              text: `Restarted ${args.service}, but no container named "${args.service}" was found afterwards.`,
            }],
            isError: true,
          };
        }
        const status = `${container.Names}\t${container.Status}`;
        if (container.State !== "running") {
          return {
            content: [{
              type: "text" as const,
              text: `Restarted ${args.service}, but it is not running (state: ${container.State}).\n${status}`,
            }],
            isError: true,
          };
        }

        return {
          content: [{
            type: "text" as const,
            text: `Restarted ${args.service}.\n${status}`,
          }],
        };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
