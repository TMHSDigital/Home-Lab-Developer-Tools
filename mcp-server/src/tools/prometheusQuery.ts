import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { nodeParam } from "../utils/node-param.js";
import { SERVICES, servicePort, curlErrorResponse, encodeQueryValue } from "../utils/service-http.js";
import { completeJson } from "../utils/json-output.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sinceSchema } from "../utils/since-param.js";
import { sh } from "../utils/shell.js";

const SERVICE = SERVICES.prometheus;

const inputSchema = {
  ...nodeParam,
  query: z.string().min(1).describe("PromQL expression to evaluate"),
  time: z
    .string()
    .optional()
    .describe("Evaluation timestamp (RFC3339 or Unix). Defaults to current time"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .optional()
    .default(100)
    .describe("Maximum number of result series to return (default 100, max 1000)"),
  start: sinceSchema(
    "Run a range query from this long ago or this date (e.g. 12h, 7d, 2026-11-01T00:00:00Z) instead of an instant query",
  ).optional(),
  end: sinceSchema("End of the range: a time this long ago or a date (default now). Needs start").optional(),
  step: z
    .string()
    .regex(/^\d{1,6}[smhd]?$/, "Use a step like 30s, 5m or 1h")
    .optional()
    .describe("Resolution of a range query (e.g. 5m). Default: the range divided into about 60 points"),
  summarize: z
    .boolean()
    .optional()
    .default(true)
    .describe("For a range query, return min/max/avg/last per series instead of every sample (default true)"),
};

const MAX_POINTS = 11_000;
const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

/** Seconds in a duration like 90, 30s, 5m, 2h or 7d. */
function durationSeconds(value: string): number {
  const m = /^(\d+)([smhd]?)$/.exec(value);
  if (!m) throw new Error(`Invalid duration: ${value}`);
  return Number(m[1]) * UNIT_SECONDS[m[2] || "s"];
}

/** Unix seconds for a relative duration (that long before now) or an ISO date. */
export function toUnixSeconds(value: string, nowMs: number = Date.now()): number {
  if (/^\d+[smhd]$/.test(value)) return Math.floor(nowMs / 1000) - durationSeconds(value);
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new Error(`Invalid time: ${value}`);
  return Math.floor(ms / 1000);
}

/** Resolve start, end and step for query_range; throws on an empty or oversized range. */
export function rangeParams(
  start: string,
  end: string | undefined,
  step: string | undefined,
  nowMs: number = Date.now(),
): { start: number; end: number; step: number } {
  const from = toUnixSeconds(start, nowMs);
  const to = end ? toUnixSeconds(end, nowMs) : Math.floor(nowMs / 1000);
  if (to <= from) throw new Error("The range is empty: start must be before end.");
  const span = to - from;
  const stepSeconds = step ? durationSeconds(step) : Math.max(1, Math.ceil(span / 60));
  if (stepSeconds < 1) throw new Error("step must be at least 1 second.");
  if (span / stepSeconds > MAX_POINTS) {
    throw new Error(`That step gives more than ${MAX_POINTS} points per series. Use a larger step.`);
  }
  return { start: from, end: to, step: stepSeconds };
}

const iso = (t: number) => new Date(t * 1000).toISOString();

/**
 * Replace each matrix series' samples with min, max, avg and last, plus the
 * first and last sample times. Anything that is not a matrix passes through.
 */
export function summarizeMatrix(json: string): string {
  let body: { data?: { result?: unknown; resultType?: string } } & Record<string, unknown>;
  try {
    body = JSON.parse(json);
  } catch {
    return json;
  }
  if (body?.data?.resultType !== "matrix" || !Array.isArray(body.data.result)) return json;
  body.data.result = (body.data.result as Array<{ metric?: unknown; values?: Array<[number, string]> }>).map((series) => {
    const samples = (series.values ?? []).map(([t, v]) => [t, Number(v)] as const).filter(([, v]) => Number.isFinite(v));
    if (samples.length === 0) return { metric: series.metric, samples: 0 };
    const values = samples.map(([, v]) => v);
    const round = (n: number) => Math.round(n * 1000) / 1000;
    return {
      metric: series.metric,
      samples: samples.length,
      min: round(Math.min(...values)),
      max: round(Math.max(...values)),
      avg: round(values.reduce((a, b) => a + b, 0) / values.length),
      last: round(values[values.length - 1]),
      first_at: iso(samples[0][0]),
      last_at: iso(samples[samples.length - 1][0]),
    };
  });
  body.data.resultType = "matrix_summary";
  return JSON.stringify(body);
}

/**
 * Keep at most `limit` series of a vector or matrix result. The response stays
 * valid JSON; a "note" field says how many series were left out.
 */
export function limitSeries(json: string, limit: number): string {
  let body: { data?: { result?: unknown; resultType?: string } } & Record<string, unknown>;
  try {
    body = JSON.parse(json);
  } catch {
    return json;
  }
  if (body?.data?.resultType !== "vector" && body?.data?.resultType !== "matrix") return json;
  const result = body?.data?.result;
  if (!Array.isArray(result) || result.length <= limit) return json;
  body.data!.result = result.slice(0, limit);
  body.note = `Showing the first ${limit} of ${result.length} series. Narrow the query or raise limit.`;
  return JSON.stringify(body);
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_prometheusQuery",
    {
      description:
        "Run a PromQL query against Prometheus. Instant by default; with start (e.g. 24h) it runs a range query " +
        "and returns min/max/avg/last per series (summarize=false returns every sample)",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      let port = SERVICE.defaultPort;
      try {
        port = servicePort(SERVICE, args.node);
        const encoded = encodeQueryValue(args.query);
        let url: string;
        if (args.start) {
          if (args.time) throw new Error("time applies to instant queries: use start and end for a range.");
          const r = rangeParams(args.start, args.end, args.step);
          url = `query_range?query=${encoded}&start=${r.start}&end=${r.end}&step=${r.step}`;
        } else {
          if (args.end || args.step) {
            throw new Error("end and step apply to range queries: set start as well.");
          }
          url = `query?query=${encoded}${args.time ? `&time=${encodeQueryValue(args.time)}` : ""}`;
        }
        const output = await execSSH(sh`curl -sf ${`http://localhost:${port}/api/v1/${url}`}`, args.node);

        let text = limitSeries(completeJson(output), args.limit ?? 100);
        if (args.start && args.summarize !== false) text = summarizeMatrix(text);
        return { content: [{ type: "text" as const, text }] };
      } catch (error) {
        return curlErrorResponse(error, SERVICE, port, {
          httpError: `${SERVICE.name} on port ${port} returned an HTTP error. Check the PromQL expression and time value.`,
        });
      }
    },
  );
}
