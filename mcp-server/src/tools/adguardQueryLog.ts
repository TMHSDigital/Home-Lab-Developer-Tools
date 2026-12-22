import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { completeJson } from "../utils/json-output.js";
import { nodeParam } from "../utils/node-param.js";
import { SERVICES, servicePort, adguardAuth, curlErrorResponse, encodeQueryValue } from "../utils/service-http.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sh } from "../utils/shell.js";

const SERVICE = SERVICES.adguard;

const inputSchema = {
  ...nodeParam,
  search: z
    .string()
    .optional()
    .describe("Filter queries by domain or client IP"),
  count: z
    .number()
    .int()
    .positive()
    .max(500)
    .optional()
    .default(25)
    .describe("Number of recent queries to return"),
  raw: z
    .boolean()
    .optional()
    .default(false)
    .describe("Return AdGuard's raw JSON instead of one compact line per query"),
};

const entrySchema = z
  .object({
    time: z.string().optional(),
    client: z.string().optional(),
    client_info: z.object({ name: z.string().optional() }).passthrough().nullish(),
    question: z.object({ name: z.string().optional(), type: z.string().optional() }).passthrough().optional(),
    reason: z.string().optional(),
    status: z.string().optional(),
    rules: z.array(z.object({ text: z.string().optional() }).passthrough()).nullish(),
    upstream: z.string().optional(),
    elapsedMs: z.union([z.string(), z.number()]).optional(),
    cached: z.boolean().optional(),
  })
  .passthrough();

/** One line per query: time, client, name and type, outcome, rule, upstream, elapsed. */
export function formatQueryLog(json: string): string {
  const body = z.object({ data: z.array(entrySchema).nullish() }).passthrough().parse(JSON.parse(json));
  const entries = body.data ?? [];
  if (entries.length === 0) return "No matching queries.";
  const lines = entries.map((e) => {
    const client = e.client_info?.name ? `${e.client} (${e.client_info.name})` : (e.client ?? "?");
    const outcome = e.reason ?? e.status ?? "?";
    const rule = e.rules?.map((r) => r.text).filter(Boolean)[0];
    const elapsed = e.elapsedMs !== undefined ? `${Math.round(Number(e.elapsedMs) * 10) / 10} ms` : "";
    const via = e.cached ? "cache" : e.upstream;
    return [
      e.time?.replace(/\.\d+/, "") ?? "?",
      client,
      `${e.question?.name ?? "?"} ${e.question?.type ?? ""}`.trim(),
      outcome,
      rule ? `rule: ${rule}` : "",
      via ? `via ${via}` : "",
      elapsed,
    ]
      .filter(Boolean)
      .join(" | ");
  });
  return [`${entries.length} queries (newest first): time | client | query | result | rule | upstream | elapsed`, ...lines].join("\n");
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_adguardQueryLog",
    {
      description: "Search the AdGuard Home DNS query log: one compact line per query (raw=true for the JSON)",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      let port = SERVICE.defaultPort;
      try {
        port = servicePort(SERVICE, args.node);
        const auth = adguardAuth(args.node);
        const params: string[] = [`limit=${args.count}`];
        if (args.search) {
          params.push(`search=${encodeQueryValue(args.search)}`);
        }
        const query = params.join("&");
        const output = await execSSH(
          sh`curl -sf ${auth} ${`http://localhost:${port}/control/querylog?${query}`}`,
          args.node,
        );

        const json = completeJson(output);
        return { content: [{ type: "text" as const, text: args.raw ? json : formatQueryLog(json) }] };
      } catch (error) {
        return curlErrorResponse(error, SERVICE, port);
      }
    },
  );
}
