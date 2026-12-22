import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { optionalText, sh } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  jail: optionalText(z.string().regex(/^[^\s\u0000-\u001f\u007f-][^\u0000-\u001f\u007f]{0,255}$/, "Use a jail name from homelab_fail2banStatus"))
    .describe("Specific jail name to query (e.g. sshd). Returns all jails if omitted"),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_fail2banStatus",
    {
      description: "List fail2ban jails, banned IPs, and ban counts",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const cmd = args.jail
          ? sh`sudo fail2ban-client status ${args.jail} 2>&1`
          : sh`sudo fail2ban-client status 2>&1`;
        const output = await execSSH(cmd, args.node);
        return { content: [{ type: "text" as const, text: output }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
