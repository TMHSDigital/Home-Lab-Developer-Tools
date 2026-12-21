import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { TOOLS } from "../../tool-registry.js";

vi.mock("../../utils/ssh-api.js", async (importOriginal) => {
  const { mockSSHModule } = await import("./helpers/mock-ssh.js");
  return mockSSHModule(await importOriginal<typeof import("../../utils/ssh-api.js")>());
});
import { useSSHMock } from "./helpers/mock-ssh.js";

import { execSSH, TIMEOUTS, assertCommandSafe } from "../../utils/ssh-api.js";
import { buildInspectCommand, formatInspect } from "../containerInspect.js";
import { buildPruneCommands } from "../dockerPrune.js";
import { buildForgetArgs } from "../backupForget.js";
import { rangeParams, summarizeMatrix, toUnixSeconds } from "../prometheusQuery.js";

const mockExecSSH = vi.mocked(execSSH);
useSSHMock(mockExecSSH, { nas: { host: "nas.local" } });

type Handler = (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;

async function invoke(tool: string, args: Record<string, unknown> = {}) {
  let handler: Handler | undefined;
  let shape: z.ZodRawShape = {};
  TOOLS[tool]({
    registerTool: (_name: string, config: { inputSchema: z.ZodRawShape }, h: Handler) => {
      shape = config.inputSchema;
      handler = h;
    },
  } as never);
  return handler!(z.object(shape).parse(args));
}

const cmd = (i = 0) => String(mockExecSSH.mock.calls[i][0]);

const INSPECT_OUTPUT = [
  JSON.stringify({
    Status: "exited",
    Running: false,
    OOMKilled: true,
    ExitCode: 137,
    Error: "",
    StartedAt: "2026-12-20T10:00:00Z",
    FinishedAt: "2026-12-21T03:12:00Z",
    Health: { Status: "unhealthy", FailingStreak: 3, Log: [{ ExitCode: 1, Output: "curl: (7) refused\nmore", End: "2026-12-21T03:11:00Z" }] },
  }),
  "12",
  JSON.stringify({ Name: "unless-stopped", MaximumRetryCount: 0 }),
  "536870912",
  "1500000000",
  "grafana/grafana:11.3.0",
  "sha256:abc",
].join("\n");

describe("containerInspect", () => {
  it("builds one quoted command that never reads the environment", () => {
    const command = buildInspectCommand("my app");
    expect(command).toContain("docker inspect --type container");
    expect(command).toContain("'my app'");
    expect(command).not.toContain("Env");
    expect(() => assertCommandSafe(command)).not.toThrow();
  });

  it("explains an OOM-killed, unhealthy container", () => {
    const text = formatInspect("grafana", INSPECT_OUTPUT + '\n__STATS__\n');
    expect(text).toContain("State: exited");
    expect(text).toContain("Exit code: 137");
    expect(text).toContain("OOMKilled: YES");
    expect(text).toContain("Restart count: 12; policy: unless-stopped");
    expect(text).toContain("Memory limit: 512 MiB; CPU limit: 1.5 CPUs");
    expect(text).toContain("Health: unhealthy (failing streak 3)");
    expect(text).toContain("exit 1: curl: (7) refused");
    expect(text).not.toContain("more");
  });

  it("adds current usage when docker stats returns a sample", async () => {
    mockExecSSH.mockResolvedValueOnce(
      INSPECT_OUTPUT + '\n__STATS__\n{"CPUPerc":"2.5%","MemUsage":"100MiB / 512MiB","MemPerc":"19.5%"}',
    );
    const result = await invoke("containerInspect", { service: "grafana" });
    expect(result.content[0].text).toContain("Usage now: CPU 2.5%, memory 100MiB / 512MiB (19.5%)");
  });

  it("reports a missing container as an error", async () => {
    mockExecSSH.mockRejectedValueOnce(new Error("Error: No such container: nope"));
    const result = await invoke("containerInspect", { service: "nope" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("No such container");
  });
});

describe("dockerPrune", () => {
  it("builds one command per target with an optional age filter, never volumes", () => {
    expect(buildPruneCommands(["dangling", "dangling", "networks"])).toEqual([
      "docker image prune -f 2>&1",
      "docker network prune -f 2>&1",
    ]);
    const [images] = buildPruneCommands(["images"], "7d");
    expect(images).toBe("docker image prune -a -f --filter 'until=168h' 2>&1");
    for (const c of buildPruneCommands(["dangling", "images", "containers", "buildCache", "networks"], "2026-11-01")) {
      expect(c).not.toContain("volume");
      expect(() => assertCommandSafe(c)).not.toThrow();
    }
  });

  it("runs each command and reports the reclaimed space", async () => {
    mockExecSSH
      .mockResolvedValueOnce("Deleted Images:\nuntagged: x\nTotal reclaimed space: 1.2GB")
      .mockResolvedValueOnce("");
    const result = await invoke("dockerPrune", { targets: ["dangling", "buildCache"], confirm: true });
    expect(mockExecSSH).toHaveBeenCalledTimes(2);
    expect(mockExecSSH.mock.calls[0][2]).toEqual({ timeoutMs: TIMEOUTS.medium });
    expect(result.content[0].text).toBe(
      "docker image prune -f\n  Total reclaimed space: 1.2GB\ndocker builder prune -f\n  Nothing to remove.",
    );
  });
});

describe("backupForget", () => {
  it("builds the retention policy with quoted filters", () => {
    expect(buildForgetArgs({ keepDaily: 7, keepWeekly: 4, tag: "my tag", host: "pi" })).toBe(
      "forget --keep-daily 7 --keep-weekly 4 --tag 'my tag' --host 'pi' --prune 2>&1",
    );
    expect(buildForgetArgs({ keepLast: 3, prune: false })).toBe("forget --keep-last 3 2>&1");
    expect(buildForgetArgs({ keepYearly: 1, dryRun: true })).toBe("forget --keep-yearly 1 --dry-run 2>&1");
  });

  it("refuses an empty policy, which would forget every snapshot", () => {
    expect(() => buildForgetArgs({})).toThrow(/at least one retention rule/);
  });

  it("runs a dry run without confirm", async () => {
    mockExecSSH.mockResolvedValueOnce("would remove 3 snapshots");
    const result = await invoke("backupForget", { keepDaily: 7, dryRun: true, confirm: false });
    expect(cmd()).toContain("forget --keep-daily 7 --dry-run");
    expect(result.content[0].text).toBe("would remove 3 snapshots");
  });

  it("forgets and prunes with the backup timeout once confirmed", async () => {
    mockExecSSH.mockResolvedValueOnce("done");
    await invoke("backupForget", { keepMonthly: 6, confirm: true });
    expect(cmd()).toContain("forget --keep-monthly 6 --prune");
    expect(mockExecSSH.mock.calls[0][2]).toEqual({ timeoutMs: TIMEOUTS.backup });
  });

  it("returns an error, and runs nothing, for an empty policy", async () => {
    const result = await invoke("backupForget", { confirm: true });
    expect(result.isError).toBe(true);
    expect(mockExecSSH).not.toHaveBeenCalled();
  });
});

describe("prometheusQuery range", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const nowS = now / 1000;

  it("converts relative and ISO times to Unix seconds", () => {
    expect(toUnixSeconds("12h", now)).toBe(nowS - 12 * 3600);
    expect(toUnixSeconds("2026-12-21T00:00:00Z", now)).toBe(nowS - 12 * 3600);
  });

  it("picks about 60 points by default and caps the point count", () => {
    expect(rangeParams("24h", undefined, undefined, now)).toEqual({ start: nowS - 86400, end: nowS, step: 1440 });
    expect(rangeParams("2h", "1h", "30s", now)).toEqual({ start: nowS - 7200, end: nowS - 3600, step: 30 });
    expect(() => rangeParams("1h", "2h", undefined, now)).toThrow(/empty/);
    expect(() => rangeParams("7d", undefined, "1s", now)).toThrow(/more than 11000 points/);
  });

  it("summarizes each series of a matrix", () => {
    const json = JSON.stringify({
      status: "success",
      data: {
        resultType: "matrix",
        result: [{ metric: { instance: "pi" }, values: [[1766300000, "50.1"], [1766300060, "70.5"], [1766300120, "60"]] }],
      },
    });
    const body = JSON.parse(summarizeMatrix(json));
    expect(body.data.resultType).toBe("matrix_summary");
    expect(body.data.result[0]).toEqual({
      metric: { instance: "pi" },
      samples: 3,
      min: 50.1,
      max: 70.5,
      avg: 60.2,
      last: 60,
      first_at: "2025-12-21T06:53:20.000Z",
      last_at: "2025-12-21T06:55:20.000Z",
    });
    const vector = JSON.stringify({ data: { resultType: "vector", result: [] } });
    expect(summarizeMatrix(vector)).toBe(vector);
  });

  it("calls query_range when start is set", async () => {
    mockExecSSH.mockResolvedValueOnce(JSON.stringify({ status: "success", data: { resultType: "matrix", result: [] } }));
    await invoke("prometheusQuery", { query: "up", start: "1h", step: "1m" });
    expect(cmd()).toMatch(/\/api\/v1\/query_range\?query=up&start=\d+&end=\d+&step=60'/);
  });

  it("refuses end or step without start", async () => {
    const result = await invoke("prometheusQuery", { query: "up", step: "1m" });
    expect(result.isError).toBe(true);
    expect(mockExecSSH).not.toHaveBeenCalled();
  });
});
