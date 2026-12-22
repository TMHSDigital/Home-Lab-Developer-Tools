import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sinceSchema, toJournalSince } from "../utils/since-param.js";
import { joinCommands, optionalText, sh } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  unit: optionalText(z.string().regex(/^[A-Za-z0-9@._:\\*?[\]-]+$/, "Use a unit name such as docker.service; * matches several"))
    .describe("Systemd unit name to filter (e.g. docker.service, ssh.service)"),
  priority: z
    .number()
    .int()
    .min(0)
    .max(7)
    .optional()
    .describe("Syslog priority level 0-7 (0=emerg, 3=err, 4=warning, 6=info, 7=debug)"),
  since: sinceSchema("Only entries newer than this (e.g. 30m, 24h, 7d, or an ISO date)").optional(),
  lines: z
    .number()
    .int()
    .positive()
    .max(1000)
    .optional()
    .default(50)
    .describe("Number of journal lines to return"),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_journalLogs",
    {
      description: "Query systemd journal logs with unit, priority, and time filters",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const parts = [sh`journalctl --no-pager -n ${args.lines}`];
        if (args.unit) parts.push(sh`--unit=${args.unit}`);
        if (args.priority !== undefined) parts.push(sh`--priority ${args.priority}`);
        if (args.since) parts.push(sh`--since=${toJournalSince(args.since)}`);
        const output = await execSSH(joinCommands(parts, " "), args.node);
        return { content: [{ type: "text" as const, text: output || "No journal entries matched the filters." }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
