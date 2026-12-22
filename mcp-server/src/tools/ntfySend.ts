import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { nodeParam } from "../utils/node-param.js";
import { SERVICES, servicePort, curlErrorResponse } from "../utils/service-http.js";
import { changesState } from "../utils/annotations.js";
import { lineSchema, optionalText, sh, type ShellCommand, TOPIC_RE } from "../utils/shell.js";

const SERVICE = SERVICES.ntfy;

const inputSchema = {
  ...nodeParam,
  topic: z
    .string()
    .regex(TOPIC_RE, "Topic names may only contain letters, digits, '-' and '_' (at most 64)")
    .describe("Ntfy topic to publish to"),
  message: z
    .string()
    .min(1)
    .describe("Notification message body"),
  title: optionalText(lineSchema())
    .describe("Notification title"),
  priority: z
    .enum(["min", "low", "default", "high", "urgent"])
    .optional()
    .describe("Notification priority level"),
  tags: optionalText(lineSchema())
    .describe("Comma-separated tags/emojis (e.g. 'warning,server')"),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_ntfySend",
    {
      description: "Send a push notification via Ntfy",
      inputSchema,
      annotations: changesState(false),
    },
    async (args) => {
      let port = SERVICE.defaultPort;
      try {
        port = servicePort(SERVICE, args.node);
        const headers: ShellCommand[] = [];
        if (args.title) headers.push(sh`-H ${`Title: ${args.title}`}`);
        if (args.priority) headers.push(sh`-H ${`Priority: ${args.priority}`}`);
        if (args.tags) headers.push(sh`-H ${`Tags: ${args.tags}`}`);
        // As input, not -d: curl would read a message starting with "@" as a file name.
        const cmd = sh`curl -sf --data-binary @- ${headers} ${`http://localhost:${port}/${args.topic}`}`.withInput(
          args.message,
          "the message",
        );
        const output = await execSSH(cmd, args.node);
        return { content: [{ type: "text" as const, text: output || `Notification sent to topic '${args.topic}'.` }] };
      } catch (error) {
        return curlErrorResponse(error, SERVICE, port);
      }
    },
  );
}
