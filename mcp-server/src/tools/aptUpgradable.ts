import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { fanOut, nodeOrAllParam } from "../utils/fan-out.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sh } from "../utils/shell.js";

const inputSchema = { ...nodeOrAllParam };

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_aptUpgradable",
    {
      description: "List upgradable packages with current and candidate versions",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (input) =>
      fanOut(input.node, async (node) => {
        const args = { ...input, node };
        try {
          // sed, unlike grep -v, exits 0 when it removes every line, so an
          // up-to-date node (apt prints only "Listing...") is not an error.
          const output = await execSSH(
            sh`apt list --upgradable 2>/dev/null | sed '/^Listing/d'`,
            args.node,
          );
          return {
            content: [{
              type: "text" as const,
              text: output || "All packages are up to date.",
            }],
          };
        } catch (error) {
          return errorResponse(error);
        }
      }),
  );
}
