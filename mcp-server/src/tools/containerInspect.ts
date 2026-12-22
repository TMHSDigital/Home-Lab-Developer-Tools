import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { redact } from "../utils/secrets.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { containerSchema, sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  service: containerSchema().describe("Exact container name to inspect"),
};

const MARK = "__STATS__";

/**
 * One round trip: the container's state, restart data, limits and image
 * (never .Config.Env, which holds secrets), then a single docker stats
 * sample. A missing container fails the inspect and is reported by name.
 */
export function buildInspectCommand(service: string): ShellCommand {
  const format =
    "{{json .State}}\n{{.RestartCount}}\n{{json .HostConfig.RestartPolicy}}\n" +
    "{{.HostConfig.Memory}}\n{{.HostConfig.NanoCpus}}\n{{.Config.Image}}\n{{.Image}}";
  return sh`docker inspect --type container -f ${format} -- ${service} 2>&1 || exit $?; echo ${MARK}; docker stats --no-stream --format '{{json .}}' -- ${service} 2>/dev/null || true`;
}

const stateSchema = z
  .object({
    Status: z.string().optional(),
    Running: z.boolean().optional(),
    Restarting: z.boolean().optional(),
    OOMKilled: z.boolean().optional(),
    ExitCode: z.number().optional(),
    Error: z.string().optional(),
    StartedAt: z.string().optional(),
    FinishedAt: z.string().optional(),
    Health: z
      .object({
        Status: z.string().optional(),
        FailingStreak: z.number().optional(),
        Log: z.array(z.object({ ExitCode: z.number().optional(), Output: z.string().optional(), End: z.string().optional() })).nullish(),
      })
      .nullish(),
  })
  .passthrough();

function bytes(n: number): string {
  if (!n) return "none";
  const units = ["B", "KiB", "MiB", "GiB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/** Turn the command output into a short report. */
export function formatInspect(service: string, output: string): string {
  const [inspect, stats = ""] = output.split(`\n${MARK}`);
  const [stateJson, restarts, policyJson, memory, nanoCpus, image, imageId] = inspect.split("\n");
  const state = stateSchema.parse(JSON.parse(stateJson));
  const policy = z.object({ Name: z.string().optional(), MaximumRetryCount: z.number().optional() }).parse(JSON.parse(policyJson));
  const lines = [
    `Container: ${service}`,
    `State: ${state.Status ?? "unknown"}${state.Restarting ? " (restarting)" : ""}`,
    `Exit code: ${state.ExitCode ?? "n/a"}${state.Error ? ` (error: ${state.Error})` : ""}`,
    `OOMKilled: ${state.OOMKilled ? "YES" : "no"}`,
    `Restart count: ${restarts}; policy: ${policy.Name || "no"}${policy.MaximumRetryCount ? ` (max ${policy.MaximumRetryCount})` : ""}`,
    `Started: ${state.StartedAt ?? "n/a"}; finished: ${state.FinishedAt?.startsWith("0001") ? "n/a" : (state.FinishedAt ?? "n/a")}`,
    `Memory limit: ${bytes(Number(memory))}; CPU limit: ${Number(nanoCpus) ? `${Number(nanoCpus) / 1e9} CPUs` : "none"}`,
    `Image: ${image} (${imageId})`,
  ];
  if (state.Health) {
    lines.push(`Health: ${state.Health.Status ?? "unknown"} (failing streak ${state.Health.FailingStreak ?? 0})`);
    for (const entry of (state.Health.Log ?? []).slice(-3)) {
      lines.push(`  ${entry.End ?? ""} exit ${entry.ExitCode ?? "?"}: ${redact(entry.Output ?? "").trim().split("\n")[0].slice(0, 200)}`);
    }
  }
  const sample = stats.trim();
  if (sample) {
    try {
      const s = z.object({ CPUPerc: z.string(), MemUsage: z.string(), MemPerc: z.string() }).parse(JSON.parse(sample));
      lines.push(`Usage now: CPU ${s.CPUPerc}, memory ${s.MemUsage} (${s.MemPerc})`);
    } catch {
      // Stats are a bonus; a stopped container has none.
    }
  }
  return lines.join("\n");
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_containerInspect",
    {
      description:
        "Explain a container's state: exit code, OOMKilled, restart count and policy, recent healthcheck results, memory and CPU limits, current usage, and image. Never returns environment variables",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const output = await execSSH(buildInspectCommand(args.service), args.node);
        return { content: [{ type: "text" as const, text: formatInspect(args.service, output) }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
