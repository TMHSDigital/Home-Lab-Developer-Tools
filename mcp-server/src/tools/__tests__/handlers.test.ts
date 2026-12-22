import { describe, it, expect, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { z } from "zod";
import { TOOLS } from "../../tool-registry.js";

vi.mock("../../utils/ssh-api.js", async (importOriginal) => {
  const { mockSSHModule } = await import("./helpers/mock-ssh.js");
  return mockSSHModule(await importOriginal<typeof import("../../utils/ssh-api.js")>());
});
import { useSSHMock } from "./helpers/mock-ssh.js";

import { execSSH, TIMEOUTS } from "../../utils/ssh-api.js";
import { CommandFailedError } from "../../utils/errors.js";
import { register as prometheusQuery } from "../prometheusQuery.js";
import { register as grafanaSnapshot } from "../grafanaSnapshot.js";
import { register as grafanaImport } from "../grafanaImport.js";
import { register as uptimeKumaStatus } from "../uptimeKumaStatus.js";
import { register as adguardRewrites } from "../adguardRewrites.js";
import { register as adguardRewriteSet } from "../adguardRewriteSet.js";
import { register as adguardStats } from "../adguardStats.js";
import { register as adguardQueryLog } from "../adguardQueryLog.js";
import { register as npmProxyHosts } from "../npmProxyHosts.js";
import { register as certList } from "../certList.js";
import { register as npmCerts } from "../npmCerts.js";
import { register as certCheck } from "../certCheck.js";
import { register as inventorySync } from "../inventorySync.js";
import { register as composePs } from "../composePs.js";
import { register as composePull } from "../composePull.js";
import { register as serviceHealth } from "../serviceHealth.js";
import { register as systemdServices } from "../systemdServices.js";
import { register as logSearch } from "../logSearch.js";
import { register as certRenew } from "../certRenew.js";
import { register as backupRun } from "../backupRun.js";
import { register as nodeStatus } from "../nodeStatus.js";
import { register as piReboot } from "../piReboot.js";
import { register as ufwStatus } from "../ufwStatus.js";
import { register as piStatus, decodeThrottled, annotateStatus } from "../piStatus.js";
import { register as alertSilences } from "../alertSilences.js";
import { register as alertSilence, buildSilenceBody } from "../alertSilence.js";
import { register as backupStatus, backupVerdict } from "../backupStatus.js";
import { register as backupCheck } from "../backupCheck.js";
import { register as backupList } from "../backupList.js";
import { register as backupDiff, limitDiff } from "../backupDiff.js";
import { register as backupRestore } from "../backupRestore.js";
import { register as volumeBackup } from "../volumeBackup.js";
import { register as adguardFilterToggle, buildSetUrlPayload } from "../adguardFilterToggle.js";
import { sh } from "../../utils/shell.js";
import { handlerOf, rawHandlerOf, type Handler } from "./helpers/capture.js";

const mockExecSSH = vi.mocked(execSSH);
useSSHMock(mockExecSSH, { nas: { host: "nas.local" } });


/** Exercise registered defaults as well as the handler for valid MCP calls. */
async function invoke(tool: string, args: Record<string, unknown> = {}) {
  let handler: Handler | undefined;
  let shape: z.ZodRawShape = {};
  TOOLS[tool]({
    registerTool: (_name: string, config: { inputSchema: z.ZodRawShape }, h: Handler) => {
      shape = config.inputSchema;
      handler = h;
    },
  } as never);
  if (!handler) throw new Error(`handler not captured: ${tool}`);
  return handler(z.object(shape).parse(args));
}

const cmd = (i = 0) => String(mockExecSSH.mock.calls[i][0]);
const failed = (code: number) => new CommandFailedError("http", code, "");

describe("alert silences", () => {
  const silence = (id: string, state: string, endsAt: string) => ({
    id,
    status: { state },
    matchers: [
      { name: "alertname", value: "HighCPU", isRegex: false, isEqual: true },
      { name: "instance", value: "pi.*", isRegex: true, isEqual: false },
    ],
    startsAt: "2026-11-18T10:00:00Z",
    endsAt,
    createdBy: "ops",
    comment: "reboot",
  });

  it("lists silences compactly, active first, and filters by state", async () => {
    const body = JSON.stringify([
      silence("old", "expired", "2026-11-17T00:00:00Z"),
      silence("now", "active", "2026-11-18T12:00:00Z"),
    ]);
    mockExecSSH.mockResolvedValueOnce(body);
    const text = (await handlerOf(alertSilences)({})).content[0].text;
    expect(cmd()).toBe("curl -sf 'http://localhost:9093/api/v2/silences'");
    expect(text.split("\n")[0]).toBe(
      'now [active] {alertname="HighCPU", instance!~"pi.*"} 2026-11-18T10:00:00Z -> 2026-11-18T12:00:00Z by ops: reboot',
    );
    mockExecSSH.mockResolvedValueOnce(body);
    expect((await handlerOf(alertSilences)({ state: "pending" })).content[0].text).toBe("No pending silences.");
  });

  it("builds a silence body for the requested window", () => {
    const now = new Date("2026-11-18T10:00:00Z");
    const body = JSON.parse(buildSilenceBody({
      action: "create",
      matchers: [{ name: "alertname", value: "it's", isRegex: false, isEqual: true }],
      duration: "90m",
      comment: "maintenance",
    }, now));
    expect(body).toEqual({
      matchers: [{ name: "alertname", value: "it's", isRegex: false, isEqual: true }],
      startsAt: "2026-11-18T10:00:00.000Z",
      endsAt: "2026-11-18T11:30:00.000Z",
      createdBy: "homelab-mcp",
      comment: "maintenance",
    });
    expect(() => buildSilenceBody({ action: "create", matchers: [], comment: "x" }, now)).toThrow(/matcher/);
    expect(() => buildSilenceBody({ action: "create", matchers: body.matchers, duration: "31d", comment: "x" }, now)).toThrow(/30d/);
  });

  it("creates a silence with a safely quoted body and reports its id", async () => {
    mockExecSSH.mockResolvedValueOnce('{"silenceID":"8e6c1b9a-6d1f-4c1e-9a43-0f5d2b7a9c10"}');
    const result = await handlerOf(alertSilence)({
      action: "create",
      matchers: [{ name: "alertname", value: "it's" }],
      comment: "maintenance",
      confirm: true,
    });
    expect(cmd()).toContain("curl -q -sf -X POST -H 'Content-Type: application/json' --data-binary @-");
    expect(JSON.parse(input()).matchers[0].value).toBe("it's");
    expect(cmd()).toContain("'http://localhost:9093/api/v2/silences'");
    expect(result.content[0].text).toContain("Silence 8e6c1b9a-6d1f-4c1e-9a43-0f5d2b7a9c10 created for 2h");
  });

  it("expires a silence by id", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    const id = "8e6c1b9a-6d1f-4c1e-9a43-0f5d2b7a9c10";
    const result = await handlerOf(alertSilence)({ action: "expire", id, confirm: true });
    expect(cmd()).toBe(`curl -sf -X DELETE 'http://localhost:9093/api/v2/silence/${id}'`);
    expect(result.content[0].text).toBe(`Silence ${id} expired.`);
  });

  it("explains a missing comment instead of calling Alertmanager", async () => {
    const result = await handlerOf(alertSilence)({ action: "create", matchers: [{ name: "a", value: "b" }], confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("needs a comment");
    expect(mockExecSSH).not.toHaveBeenCalled();
  });
});

describe("restic tools", () => {
  it.each([
    ["backupStatus", backupStatus, {}],
    ["backupCheck", backupCheck, {}],
    ["backupList", backupList, {}],
    ["backupDiff", backupDiff, { snapshotA: "aaa", snapshotB: "bbb" }],
    ["backupRestore", backupRestore, { snapshot: "aaa", target: "/tmp/r", confirm: true }],
    ["volumeBackup", volumeBackup, { volume: "grafana_data", confirm: true }],
  ] as const)("%s loads the restic env file and passes the password file", async (_name, register, args) => {
    process.env.HOMELAB_RESTIC_PASSWORD_FILE = "/root/.restic-pass";
    mockExecSSH.mockResolvedValueOnce("[]");
    await handlerOf(register)({ ...args });
    expect(cmd()).toContain(`exec restic "$@"' '/etc/restic-env' -r '/mnt/backup/restic' --password-file '/root/.restic-pass' `);
  });

  it("names the password settings when restic cannot get a password", async () => {
    mockExecSSH.mockRejectedValueOnce(
      new CommandFailedError("restic", 1, "Fatal: an empty password is not allowed by default"),
    );
    const result = await handlerOf(backupDiff)({ snapshotA: "aaa", snapshotB: "bbb" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HOMELAB_RESTIC_ENV_FILE");
  });
});

describe("backupDiff", () => {
  const diff = [
    "comparing snapshot aaa to bbb:",
    "",
    ...Array.from({ length: 250 }, (_, i) => `${i % 3 === 0 ? "+" : i % 3 === 1 ? "-" : "M"}    /opt/data/file${i}`),
    "",
    "Files:         84 new,    83 removed,    83 changed",
    "Dirs:           0 new,     0 removed",
    "Others:         0 new,     0 removed",
    "Data Blobs:    90 new,    80 removed",
    "Tree Blobs:     3 new,     3 removed",
    "  Added:   12.000 MiB",
    "  Removed: 11.000 MiB",
  ].join("\n");

  it("lists the first `limit` changed paths and keeps the statistics", async () => {
    mockExecSSH.mockResolvedValueOnce(diff);
    const text = (await handlerOf(backupDiff)({ snapshotA: "aaa", snapshotB: "bbb", limit: 100 })).content[0].text;
    expect(mockExecSSH.mock.calls[0][2]).toEqual({ timeoutMs: 300_000 });
    expect(text).toContain("+    /opt/data/file0");
    expect(text).toContain("/opt/data/file99\n");
    expect(text).not.toContain("/opt/data/file100");
    expect(text).toContain("Files:         84 new");
    expect(text).toContain("  Removed: 11.000 MiB");
    expect(text.endsWith("(150 of 250 changed paths omitted; raise limit to see more)")).toBe(true);
  });

  it("returns statistics only with limit 0 and everything when under the limit", () => {
    const statsOnly = limitDiff(diff, 0);
    expect(statsOnly).not.toMatch(/\/opt\/data\/file/);
    expect(statsOnly).toContain("Tree Blobs:");
    expect(limitDiff(diff, 1000)).toBe(diff);
  });
});

describe("backup verification", () => {
  const now = new Date("2026-11-18T12:00:00Z");
  const snaps = (...times: string[]) =>
    JSON.stringify(times.map((time, i) => ({ short_id: `s${i}`, time, hostname: "pi", paths: ["/opt"], tags: null })));

  it("reports OK for a fresh snapshot, using the newest one", () => {
    const json = snaps("2026-11-10T03:00:00Z", "2026-11-18T07:00:00Z");
    expect(backupVerdict(json, 26, now)).toBe(
      "OK: latest snapshot 5h old (2026-11-18T07:00:00.000Z, limit 26h)",
    );
  });

  it("reports STALE for an old snapshot and when there are none", () => {
    expect(backupVerdict(snaps("2026-11-15T12:00:00Z"), 26, now)).toMatch(/^STALE: latest snapshot 3d old/);
    expect(backupVerdict("[]", 26, now)).toBe("STALE: no snapshots found in the repository.");
    expect(backupVerdict("null", 26, now)).toMatch(/^STALE: no snapshots/);
  });

  it("backupStatus puts the verdict above the snapshot list", async () => {
    mockExecSSH.mockResolvedValueOnce(snaps(new Date(Date.now() - 3_600_000).toISOString()));
    const text = (await handlerOf(backupStatus)({ count: 5, maxAgeHours: 26 })).content[0].text;
    expect(cmd()).toContain("snapshots --latest 5 --json");
    expect(text.split("\n")[0]).toMatch(/^OK: latest snapshot 1h old/);
    expect(text).toContain('"id":"s0"');
  });

  it("backupCheck runs restic check with a long timeout and an optional data subset", async () => {
    mockExecSSH.mockResolvedValueOnce("no errors were found");
    const result = await handlerOf(backupCheck)({ readDataSubset: "5%" });
    expect(cmd()).toContain(`-r '/mnt/backup/restic' check --read-data-subset='5%' 2>&1`);
    expect(mockExecSSH.mock.calls[0][2]).toEqual({ timeoutMs: 1_800_000 });
    expect(result.content[0].text).toBe("no errors were found");
  });

  it("backupCheck reports a failed check as an error", async () => {
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("restic", 1, "error: pack abc: not found"));
    const result = await handlerOf(backupCheck)({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("pack abc");
  });
});

describe("bounded JSON output", () => {
  const snap = (id: string, time: string) =>
    ({ short_id: id, id: id + "0000", time, hostname: "pi", paths: ["/opt"], tags: null });

  it("backupList returns the newest snapshots, compact, up to count", async () => {
    mockExecSSH.mockResolvedValueOnce(JSON.stringify([
      snap("aaa", "2026-01-01T00:00:00Z"),
      snap("ccc", "2026-03-01T00:00:00Z"),
      snap("bbb", "2026-02-01T00:00:00Z"),
    ]));
    const text = (await handlerOf(backupList)({ count: 2 })).content[0].text;
    const lines = text.split("\n");
    expect(lines[0]).toBe("Showing the newest 2 of 3 snapshots. Raise count or add filters to see more.");
    expect(JSON.parse(lines[1])).toEqual({ id: "ccc", time: "2026-03-01T00:00:00Z", host: "pi", paths: ["/opt"], tags: [] });
    expect(JSON.parse(lines[2]).id).toBe("bbb");
    expect(lines).toHaveLength(3);
  });

  it("backupList reduces the snapshot list on the node and reads the reduced form", async () => {
    mockExecSSH.mockResolvedValueOnce(JSON.stringify({ total: 4700, snapshots: [snap("zzz", "2026-12-01T00:00:00Z")] }));
    const text = (await handlerOf(backupList)({ count: 1, tag: "it's" })).content[0].text;
    expect(cmd()).toContain("python3 -c");
    expect(cmd()).toContain("s[:1]");
    expect(cmd()).toContain(String.raw`--tag 'it'\''s'`);
    expect(text.split("\n")[0]).toBe("Showing the newest 1 of 4700 snapshots. Raise count or add filters to see more.");
  });

  it("backupList defaults to 20 snapshots", async () => {
    const many = Array.from({ length: 25 }, (_, i) => snap(`s${i}`, new Date(Date.UTC(2026, 0, i + 1)).toISOString()));
    mockExecSSH.mockResolvedValueOnce(JSON.stringify(many));
    const text = (await handlerOf(backupList)({})).content[0].text;
    expect(text.split("\n")).toHaveLength(21);
  });

  it.each([
    ["backupList", () => backupList, {}],
    ["prometheusQuery", () => prometheusQuery, { query: "up" }],
    ["npmProxyHosts", () => npmProxyHosts, {}],
  ] as const)("%s reports cut JSON instead of returning it", async (name, get, args) => {
    mockExecSSH.mockResolvedValueOnce('[output truncated: showing last 10 of 2000000 bytes]\n"x": 1}]');
    const result = await handlerOf(get())({ ...args });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("larger than HOMELAB_MAX_OUTPUT_BYTES");
  });

  it("prometheusQuery keeps at most limit series and stays valid JSON", async () => {
    const result = Array.from({ length: 5 }, (_, i) => ({ metric: { i: String(i) }, value: [0, "1"] }));
    mockExecSSH.mockResolvedValueOnce(JSON.stringify({ status: "success", data: { resultType: "vector", result } }));
    const body = JSON.parse((await handlerOf(prometheusQuery)({ query: "up", limit: 2 })).content[0].text);
    expect(body.data.result).toHaveLength(2);
    expect(body.note).toBe("Showing the first 2 of 5 series. Narrow the query or raise limit.");
  });
});

describe('node: "all" fan-out', () => {
  it("piStatus annotates each node's hardware output and preserves offline errors", async () => {
    mockExecSSH.mockResolvedValueOnce("throttled=0x1").mockRejectedValueOnce(new Error("nas unavailable"));
    const result = await invoke("piStatus", { node: "all" });
    expect(mockExecSSH.mock.calls.map((call) => call[1])).toEqual([undefined, "nas"]);
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("1 of 2 nodes responded.");
    expect(result.content[0].text).toContain("Under-voltage: now YES, since boot no");
    expect(result.content[0].text).toContain("=== nas (nas.local) ===\nError: nas unavailable");
  });
  it("nodeStatus reports every node, with per-node errors for offline ones", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local" }, zero: { host: "zero.local" } });
    mockExecSSH.mockImplementation(async (_cmd, node) => {
      if (node === "zero") throw new Error("Cannot connect to zero.local\nmore detail");
      return `up on ${node ?? "default"}`;
    });
    const result = await handlerOf(nodeStatus)({ node: "all" });
    expect(result.isError).toBeUndefined();
    expect(mockExecSSH.mock.calls.map((c) => c[1])).toEqual([undefined, "nas", "zero"]);
    expect(result.content[0].text).toBe(
      "2 of 3 nodes responded.\n\n" +
        "=== default (raspberrypi.local) ===\nup on default\n\n" +
        "=== nas (nas.local) ===\nup on nas\n\n" +
        "=== zero (zero.local) ===\nError: Cannot connect to zero.local",
    );
  });

  it("serviceHealth fans out and is an error only when every node fails", async () => {
    const row = JSON.stringify({ Names: "web", State: "exited", Status: "Exited (1)", Ports: "" });
    mockExecSSH.mockResolvedValueOnce(row).mockRejectedValueOnce(new Error("timeout"));
    const mixed = await handlerOf(serviceHealth)({ node: "all" });
    expect(mixed.isError).toBeUndefined();
    expect(mixed.content[0].text).toContain("=== default (raspberrypi.local) ===\nNAMES\tSTATUS\tPORTS");
    expect(mixed.content[0].text).toContain("Containers needing attention: web");
    expect(mixed.content[0].text).toContain("=== nas (nas.local) ===\nError: timeout");

    mockExecSSH.mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down"));
    const allDown = await handlerOf(serviceHealth)({ node: "all" });
    expect(allDown.isError).toBe(true);
    expect(allDown.content[0].text).toContain("0 of 2 nodes responded.");
  });

  it("fanOut tools keep each node's own error text and fail only when every node fails", async () => {
    mockExecSSH
      .mockResolvedValueOnce("Status: active")
      .mockRejectedValueOnce(new CommandFailedError("ufw", 1, "sudo: a password is required"));
    const result = await handlerOf(ufwStatus)({ node: "all" });
    expect(result.isError).toBeUndefined();
    expect(mockExecSSH.mock.calls.map((c) => c[1])).toEqual([undefined, "nas"]);
    expect(result.content[0].text).toContain("1 of 2 nodes responded.");
    expect(result.content[0].text).toContain("=== default (raspberrypi.local) ===\nStatus: active");
    expect(result.content[0].text).toContain("=== nas (nas.local) ===\nError: [CommandFailedError] sudo: a password is required");

    mockExecSSH.mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down"));
    expect((await handlerOf(ufwStatus)({ node: "all" })).isError).toBe(true);
  });

  it("fanOut tools return the single-node result unchanged for a named node", async () => {
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("restic", 1, "Fatal: unable to open config file"));
    const result = await handlerOf(backupStatus)({ node: "nas" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Check HOMELAB_BACKUP_REPO");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
  });

  it("keeps single-node behavior for a named node", async () => {
    mockExecSSH.mockResolvedValueOnce("up");
    const result = await handlerOf(nodeStatus)({ node: "nas" });
    expect(result.content[0].text).toBe("up");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
  });
});

describe("piReboot", () => {
  it("lists the running containers before rebooting so they can be checked afterwards", async () => {
    mockExecSSH
      .mockResolvedValueOnce("adguard\ngrafana\n")
      .mockResolvedValueOnce("up 3 days")
      .mockResolvedValueOnce("");
    const text = (await handlerOf(piReboot)({ confirm: true })).content[0].text;
    expect(text).toContain("Warning: 2 running container(s) will be stopped.");
    expect(text).toContain("Running containers before reboot: adguard, grafana");
    expect(text).toContain("post-reboot-verify");
    expect(cmd(2)).toBe("sudo shutdown -r +0");
  });
});

describe("piStatus", () => {
  it("decodes throttle flags for now and since boot", () => {
    expect(decodeThrottled(0x50005)).toEqual([
      "Under-voltage: now YES, since boot YES",
      "ARM frequency capped: now no, since boot no",
      "Throttled: now YES, since boot YES",
      "Soft temperature limit: now no, since boot no",
    ]);
    expect(decodeThrottled(0x80000)).toContain("Soft temperature limit: now no, since boot YES");
    expect(decodeThrottled(0).every((l) => l.endsWith("now no, since boot no"))).toBe(true);
  });

  it("annotates the raw vcgencmd values and leaves N/A alone", () => {
    const out = "=== ARM Clock ===\nfrequency(0)=2400000000\n\n=== Throttle Status ===\nthrottled=0x10000\n";
    expect(annotateStatus(out)).toBe(
      "=== ARM Clock ===\nfrequency(0)=2400000000 (2400 MHz)\n\n=== Throttle Status ===\nthrottled=0x10000\n" +
        "Under-voltage: now no, since boot YES\nARM frequency capped: now no, since boot no\n" +
        "Throttled: now no, since boot no\nSoft temperature limit: now no, since boot no\n",
    );
    expect(annotateStatus("=== Throttle Status ===\nN/A\n")).toBe("=== Throttle Status ===\nN/A\n");
  });

  it("asks for clock, voltage and throttle state with N/A fallbacks", async () => {
    mockExecSSH.mockResolvedValueOnce("=== Core Voltage ===\nvolt=0.8600V\n\n=== Throttle Status ===\nthrottled=0x0\n");
    const text = (await handlerOf(piStatus)({})).content[0].text;
    expect(cmd()).toContain("vcgencmd measure_clock arm");
    expect(cmd()).toContain("vcgencmd measure_volts core");
    expect(cmd()).toContain("vcgencmd get_throttled; else echo 'N/A'");
    expect(text).toContain("volt=0.8600V");
    expect(text).toContain("Under-voltage: now no, since boot no");
  });
});

describe("serviceRestart", () => {
  const row = (name: string, state: string, status: string) =>
    JSON.stringify({ Names: name, State: state, Status: status, Ports: "" });

  it("reads status for the exact container name, including stopped containers", async () => {
    mockExecSSH.mockResolvedValueOnce("grafana").mockResolvedValueOnce(row("grafana", "running", "Up 2 seconds"));
    const result = await invoke("serviceRestart", { service: "grafana", node: "nas", confirm: true });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe("Restarted grafana.\ngrafana\tUp 2 seconds");
    expect(cmd(0)).toBe("docker restart -- 'grafana'");
    expect(cmd(1)).toBe("docker ps -a --filter 'name=^/?grafana$' --format '{{json .}}'");
    expect(mockExecSSH.mock.calls.map((c) => c[1])).toEqual(["nas", "nas"]);
  });

  it("escapes regex characters in the name filter", async () => {
    mockExecSSH.mockResolvedValueOnce("").mockResolvedValueOnce(row("app.v2", "running", "Up 1 second"));
    await invoke("serviceRestart", { service: "app.v2", confirm: true });
    expect(cmd(1)).toContain("--filter 'name=^/?app\\.v2$'");
  });

  it("reports a container that exited after the restart as a failure", async () => {
    mockExecSSH.mockResolvedValueOnce("grafana").mockResolvedValueOnce(row("grafana", "exited", "Exited (1) 1 second ago"));
    const result = await invoke("serviceRestart", { service: "grafana", confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      "Restarted grafana, but it is not running (state: exited).\ngrafana\tExited (1) 1 second ago",
    );
  });

  it("reports a missing container as a failure", async () => {
    mockExecSSH.mockResolvedValueOnce("grafana").mockResolvedValueOnce("");
    const result = await invoke("serviceRestart", { service: "grafana", confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('no container named "grafana" was found');
  });

  it("returns the restart error without reading status", async () => {
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("docker", 1, "No such container: grafana"));
    const result = await invoke("serviceRestart", { service: "grafana", confirm: true });
    expect(result.isError).toBe(true);
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
  });
});

describe("serviceHealth", () => {
  const row = (name: string, state: string, status: string) =>
    JSON.stringify({ Names: name, State: state, Status: status, Ports: "80/tcp" });

  it.each(["exited", "dead", "restarting", "created", "paused", "removing"])(
    "reports %s containers as problems alongside running containers",
    async (state) => {
      mockExecSSH.mockResolvedValueOnce([
        row("web", "running", "Up 2 hours (healthy)"),
        row("worker", state, state),
      ].join("\n"));
      const result = await handlerOf(serviceHealth)({ node: "lab" });
      expect(result.content[0].text).toContain("Containers needing attention: worker");
      expect(result.content[0].text).not.toContain("All containers healthy");
      expect(mockExecSSH).toHaveBeenCalledTimes(1);
      expect(cmd()).toContain("docker ps -a");
      expect(mockExecSSH.mock.calls[0][1]).toBe("lab");
    },
  );

  it.each(["unhealthy", "health: starting"])("reports running containers with %s checks", async (health) => {
    mockExecSSH.mockResolvedValueOnce(row("web", "running", `Up 2 minutes (${health})`));
    const result = await handlerOf(serviceHealth)({});
    expect(result.content[0].text).toContain("Containers needing attention: web");
  });

  it("reports an empty selection without claiming it is healthy", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    const result = await handlerOf(serviceHealth)({ service: "missing" });
    expect(result.content[0].text).toBe('No containers matched "missing".');
    expect(cmd()).toContain("--filter 'name=^/?missing$'");
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
  });

  it("reports no containers when the unfiltered list is empty", async () => {
    mockExecSSH.mockResolvedValueOnce("\n");
    expect((await handlerOf(serviceHealth)({})).content[0].text).toBe("No containers found.");
  });

  it("quotes the service filter as one shell argument", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    await rawHandlerOf(serviceHealth)({ service: "web'$(id)" });
    expect(cmd()).toContain("--filter 'name=^/?web'\\''\\$\\(id\\)$'");
  });

  it("keeps the container table and reports a problem-free running set", async () => {
    mockExecSSH.mockResolvedValueOnce(row("web", "running", "Up 2 hours (healthy)"));
    const result = await handlerOf(serviceHealth)({});
    expect(result.content[0].text).toContain("NAMES\tSTATUS\tPORTS\nweb\tUp 2 hours (healthy)\t80/tcp");
    expect(result.content[0].text).toContain("No container problems detected.");
  });

  it("does not report malformed output as healthy", async () => {
    mockExecSSH.mockResolvedValueOnce("not JSON");
    expect((await handlerOf(serviceHealth)({})).isError).toBe(true);
  });
});

describe("serviceHealth exact names", () => {
  it("anchors the name filter and escapes regex characters", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    await handlerOf(serviceHealth)({ service: "grafana" });
    expect(cmd()).toContain("--filter 'name=^/?grafana$'");
    mockExecSSH.mockResolvedValueOnce("");
    await handlerOf(serviceHealth)({ service: "app.v2" });
    expect(cmd(1)).toContain("--filter 'name=^/?app\\.v2$'");
  });
});

describe("prometheusQuery", () => {
  it("URL-encodes the query and returns the API response", async () => {
    mockExecSSH.mockResolvedValueOnce('{"status":"success"}');
    const result = await handlerOf(prometheusQuery)({ query: 'up{job="node"}' });
    expect(result.content[0].text).toBe('{"status":"success"}');
    expect(cmd()).toContain("localhost:9090/api/v1/query?query=up%7Bjob%3D%22node%22%7D");
  });

  it("encodes single quotes and other characters encodeURIComponent leaves bare", async () => {
    mockExecSSH.mockResolvedValueOnce('{"status":"success"}');
    await handlerOf(prometheusQuery)({ query: "count(up{job='node'})*2!", time: "2026-11-18T10:00:00Z" });
    const url = /'(http:[^']*)'/.exec(cmd())?.[1];
    expect(url).toBe(
      "http://localhost:9090/api/v1/query?query=count%28up%7Bjob%3D%27node%27%7D%29%2A2%21&time=2026-11-18T10%3A00%3A00Z",
    );
    expect(cmd().match(/'/g)).toHaveLength(2);
  });

  it("maps connection and HTTP errors", async () => {
    const h = handlerOf(prometheusQuery);
    mockExecSSH.mockRejectedValueOnce(failed(7));
    expect((await h({ query: "up" })).content[0].text).toContain("Could not connect to Prometheus on port 9090");
    mockExecSSH.mockRejectedValueOnce(failed(22));
    expect((await h({ query: "up(" })).content[0].text).toContain("Check the PromQL expression");
  });
});

/** What a command receives on standard input. */
const input = (call = 0) => (mockExecSSH.mock.calls[call][2] as { stdin: string }).stdin;

describe("adguardQueryLog", () => {
  it("applies the default count and the real node registry's port and credentials", async () => {
    process.env.HOMELAB_ADGUARD_PORT = "3000";
    process.env.HOMELAB_NODES = JSON.stringify({
      nas: { host: "nas.local", env: { HOMELAB_ADGUARD_PORT: "3001", HOMELAB_ADGUARD_USER: "dns", HOMELAB_ADGUARD_PASSWORD: "test-password" } },
    });
    mockExecSSH.mockResolvedValueOnce('{"data":[]}');
    const result = await invoke("adguardQueryLog", { node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith(
      "curl -q -sf -K -  'http://localhost:3001/control/querylog?limit=25'",
      "nas",
      { stdin: 'user = "dns:test-password"\n' },
    );
    expect(result.content[0].text).toBe("No matching queries.");
  });
  it("prints one compact line per query, or the raw JSON on request", async () => {
    const log = JSON.stringify({
      data: [
        {
          time: "2026-12-21T10:00:00.123456Z",
          client: "192.168.1.20",
          client_info: { name: "laptop" },
          question: { name: "ads.example", type: "A" },
          reason: "FilteredBlackList",
          rules: [{ text: "||ads.example^", filter_list_id: 1 }],
          upstream: "",
          elapsedMs: "0.5321",
          answer: [{ type: "A", value: "0.0.0.0", ttl: 10 }],
        },
        { time: "2026-12-21T09:59:00Z", client: "192.168.1.30", question: { name: "github.com", type: "AAAA" }, reason: "NotFilteredNotFound", upstream: "https://dns.quad9.net:443/dns-query", elapsedMs: "21.04" },
      ],
    });
    mockExecSSH.mockResolvedValueOnce(log);
    const text = (await invoke("adguardQueryLog")).content[0].text;
    expect(text.split("\n")).toEqual([
      "2 queries (newest first): time | client | query | result | rule | upstream | elapsed",
      "2026-12-21T10:00:00Z | 192.168.1.20 (laptop) | ads.example A | FilteredBlackList | rule: ||ads.example^ | 0.5 ms",
      "2026-12-21T09:59:00Z | 192.168.1.30 | github.com AAAA | NotFilteredNotFound | via https://dns.quad9.net:443/dns-query | 21 ms",
    ]);
    mockExecSSH.mockResolvedValueOnce(log);
    expect((await invoke("adguardQueryLog", { raw: true })).content[0].text).toBe(log);
  });
  it("encodes the search term, including single quotes", async () => {
    mockExecSSH.mockResolvedValueOnce('{"data":[]}');
    await handlerOf(adguardQueryLog)({ count: 25, search: "o'reilly (x)" });
    expect(cmd()).toContain("/control/querylog?limit=25&search=o%27reilly%20%28x%29'");
    expect(cmd()).not.toContain("o'reilly");
  });
});

describe("grafanaSnapshot", () => {
  it("uses a bearer token when HOMELAB_GRAFANA_TOKEN is set", async () => {
    process.env.HOMELAB_GRAFANA_TOKEN = "test-token";
    mockExecSSH.mockResolvedValueOnce("{}");
    await handlerOf(grafanaSnapshot)({ dashboard: "abc123" });
    expect(input()).toBe('header = "Authorization: Bearer test-token"\n');
    expect(cmd()).toContain("/api/dashboards/uid/abc123");
  });

  it("mentions the dashboard UID on HTTP errors", async () => {
    mockExecSSH.mockRejectedValueOnce(failed(22));
    const result = await handlerOf(grafanaSnapshot)({ dashboard: "missing-uid" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('dashboard UID "missing-uid"');
  });
});

describe("grafanaImport", () => {
  const args = { dashboardJson: '{"title":"Pi"}', confirm: true };
  const success = JSON.stringify({ status: "success", uid: "pi", url: "/d/pi/pi" });
  const payload = () => JSON.parse(input().split("\n")[1]);

  it("imports a raw dashboard via stdin and returns its UID and URL", async () => {
    const dashboard = { title: "台北's Pi", panels: [{ description: "private-json; $(touch /tmp/never)" }] };
    mockExecSSH.mockResolvedValueOnce(success);
    const result = await handlerOf(grafanaImport)({ ...args, dashboardJson: JSON.stringify(dashboard) });
    expect(cmd()).toContain("-X POST");
    expect(cmd()).toContain("--data-binary @-");
    expect(cmd()).toContain("http://localhost:3000/api/dashboards/db");
    expect(cmd()).not.toContain("private-json");
    expect(cmd()).not.toContain("touch");
    expect(payload()).toEqual({ dashboard: { ...dashboard, id: null, version: 0 }, folderUid: "", overwrite: false });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("UID: pi\nURL: /d/pi/pi");
  });

  it.each([undefined, "another-folder", ""])("imports snapshot envelopes with folder override %j", async (folderUid) => {
    mockExecSSH.mockResolvedValueOnce(success);
    await handlerOf(grafanaImport)({
      ...args, folderUid, overwrite: true,
      dashboardJson: JSON.stringify({ dashboard: { title: "Pi", uid: "pi", id: 42, version: 10, panels: [] }, meta: { folderUid: "lab", folderId: 7 } }),
    });
    expect(payload()).toEqual({ dashboard: { title: "Pi", uid: "pi", id: null, version: 0, panels: [] }, folderUid: folderUid ?? "lab", overwrite: true });
  });

  it("does not let a saved ID or version bypass overwrite=false", async () => {
    mockExecSSH.mockResolvedValueOnce(success);
    await handlerOf(grafanaImport)({ ...args, dashboardJson: '{"title":"Pi","uid":"pi","id":42,"version":10}' });
    expect(payload()).toMatchObject({ dashboard: { id: null, version: 0, uid: "pi" }, overwrite: false });
  });

  it("uses the selected node's auth and port", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local", env: {
      HOMELAB_GRAFANA_TOKEN: "node-token", HOMELAB_GRAFANA_PORT: "3300",
    } } });
    mockExecSSH.mockResolvedValueOnce(success);
    await handlerOf(grafanaImport)({ ...args, node: "nas" });
    expect(input()).toMatch(/^header = "Authorization: Bearer node-token"\n\{/);
    expect(cmd()).toContain("localhost:3300/");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
  });

  it.each([undefined, false])("previews without confirm=%j and hides credentials and dashboard content", async (confirm) => {
    vi.stubEnv("HOMELAB_GRAFANA_TOKEN", "secret' token-tail");
    const result = await rawHandlerOf(grafanaImport)({ ...args, confirm, folderUid: "lab", overwrite: true,
      dashboardJson: '{"title":"Pi","panels":[{"description":"private-json"}]}' });
    const text = result.content[0].text;
    expect(mockExecSSH).not.toHaveBeenCalled();
    expect(text).toContain("folder: lab; overwrite: true");
    expect(text).toContain("/api/dashboards/db");
    expect(text).not.toMatch(/secret|token-tail|private-json/);
  });

  it.each(["not-json", "null", "[]", '{"title":""}', " ".repeat(1024 * 1024 + 1)])
    ("rejects invalid or oversized input before connecting (case %#)", async (dashboardJson) => {
      const result = await rawHandlerOf(grafanaImport)({ ...args, dashboardJson });
      expect(result.isError).toBe(true);
      expect(mockExecSSH).not.toHaveBeenCalled();
    });

  it.each(["{}", "[]", "null", '{"uid":"pi","url":"/d/pi","status":"error"}', '{"uid":"pi","status":"success"}', "<html>login</html>", "[output truncated: showing last 5 of 100 bytes]\nhello"])
    ("does not report success for an invalid response: %s", async (output) => {
      mockExecSSH.mockResolvedValueOnce(output);
      const result = await handlerOf(grafanaImport)(args);
      expect(result.isError).toBe(true);
      expect(result.content[0].text).not.toContain("Dashboard imported.");
    });

  it("explains auth, folders and overwrite conflicts on an HTTP failure", async () => {
    mockExecSSH.mockRejectedValueOnce(failed(22));
    const result = await handlerOf(grafanaImport)(args);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/HOMELAB_GRAFANA_TOKEN.*destination folder.*overwrite=true/);
  });

  it("keeps the token out of errors that include the command", async () => {
    vi.stubEnv("HOMELAB_GRAFANA_TOKEN", "secret' token-tail");
    mockExecSSH.mockImplementationOnce(async (command) => { throw new Error(String(command)); });
    const result = await handlerOf(grafanaImport)(args);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).not.toMatch(/secret|token-tail/);
  });
});

describe("uptimeKumaStatus", () => {
  const page = JSON.stringify({
    publicGroupList: [{ monitorList: [{ id: 1, name: "Grafana" }, { id: 2, name: "AdGuard" }, { id: 3, name: "NPM" }] }],
  });
  const beats = (id: number, latest: number) =>
    Array.from({ length: 100 }, (_, i) => ({
      status: i === 99 ? latest : 1,
      time: `2026-11-18 ${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00`,
      msg: i === 99 && latest === 0 ? "connect ECONNREFUSED" : "",
      ping: 10 + id,
    }));
  const heartbeats = JSON.stringify({
    heartbeatList: { 1: beats(1, 1), 2: beats(2, 0), 3: beats(3, 1) },
    uptimeList: { "1_24": 1, "2_24": 0.9876, "3_24": 0.999 },
  });
  const body = `${page}\n@@HEARTBEATS@@\n${heartbeats}`;

  it("queries the requested status page slug", async () => {
    mockExecSSH.mockResolvedValueOnce(body);
    await handlerOf(uptimeKumaStatus)({ slug: "homelab" });
    expect(cmd()).toContain("localhost:3001/api/status-page/homelab'");
    expect(cmd()).toContain("localhost:3001/api/status-page/heartbeat/homelab");
  });

  it("returns one line per monitor, problems first, instead of 300 raw heartbeats", async () => {
    mockExecSSH.mockResolvedValueOnce(body);
    const text = (await handlerOf(uptimeKumaStatus)({})).content[0].text;
    expect(text.split("\n")).toEqual([
      'Status page "default":',
      "3 monitors: 2 UP, 1 DOWN.",
      "AdGuard (id 2): DOWN, last check 2026-11-18 01:39:00, ping 12 ms, 24h uptime 98.8%, message: connect ECONNREFUSED",
      "Grafana (id 1): UP, last check 2026-11-18 01:39:00, ping 11 ms, 24h uptime 100.0%",
      "NPM (id 3): UP, last check 2026-11-18 01:39:00, ping 13 ms, 24h uptime 99.9%",
    ]);
    expect(text.length).toBeLessThan(500);
  });

  it("adds a short status history when beats > 1", async () => {
    mockExecSSH.mockResolvedValueOnce(body);
    const text = (await handlerOf(uptimeKumaStatus)({ beats: 3 })).content[0].text;
    expect(text).toContain("AdGuard (id 2): DOWN");
    expect(text).toContain("history (oldest first): UUD");
  });

  it("reports a truncated response instead of returning cut JSON", async () => {
    mockExecSSH.mockResolvedValueOnce("[output truncated: showing last 100 of 2000000 bytes]\n...");
    const result = await handlerOf(uptimeKumaStatus)({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HOMELAB_MAX_OUTPUT_BYTES");
  });

  it("explains a missing status page", async () => {
    mockExecSSH.mockRejectedValueOnce(failed(22));
    const result = await handlerOf(uptimeKumaStatus)({});
    expect(result.content[0].text).toContain('status page "default"');
  });
});

describe("adguardStats", () => {
  it("honors HOMELAB_ADGUARD_PORT", async () => {
    process.env.HOMELAB_ADGUARD_PORT = "8053";
    mockExecSSH.mockResolvedValueOnce('{"num_dns_queries":1}');
    const result = await handlerOf(adguardStats)({});
    expect(result.content[0].text).toContain("num_dns_queries");
    expect(cmd()).toContain("localhost:8053/control/stats");
  });

  it("rejects an invalid port setting without running anything", async () => {
    process.env.HOMELAB_ADGUARD_PORT = "not-a-port";
    const result = await handlerOf(adguardStats)({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HOMELAB_ADGUARD_PORT must be a port number");
    expect(mockExecSSH).not.toHaveBeenCalled();
  });
});

describe("npmProxyHosts", () => {
  it("logs in and lists proxy hosts in one SSH round trip", async () => {
    mockExecSSH.mockResolvedValueOnce('[{"id":1}]');
    const result = await handlerOf(npmProxyHosts)({});
    expect(result.content[0].text).toBe('[{"id":1}]');
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
    expect(cmd()).toContain("'http://localhost:81/api/tokens'");
    expect(cmd()).toContain(`"$token" | curl -q -sf -K - 'http://localhost:81/api/nginx/proxy-hosts'`);
  });

  it("reports a login response without a token", async () => {
    mockExecSSH.mockRejectedValueOnce(
      new CommandFailedError("npm", 65, "Nginx Proxy Manager login returned no token. Check HOMELAB_NPM_EMAIL and HOMELAB_NPM_PASSWORD."),
    );
    const result = await handlerOf(npmProxyHosts)({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("returned no token");
  });
});

describe("npmCerts and certList", () => {
  it.each(["npmCerts", "certList"])("%s logs in and uses its token in the certificate request", async (tool) => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local", env: {
      HOMELAB_NPM_PORT: "8181", HOMELAB_NPM_EMAIL: "admin@example.com", HOMELAB_NPM_PASSWORD: "test-password",
    } } });
    if (tool === "certList") mockExecSSH.mockResolvedValueOnce("__CERTBOT_NOT_INSTALLED__");
    mockExecSSH.mockResolvedValueOnce("[]");
    const result = await invoke(tool, { node: "nas" });
    const command = cmd(tool === "certList" ? 1 : 0);
    expect(input(tool === "certList" ? 1 : 0)).toBe('{"identity":"admin@example.com","secret":"test-password"}');
    expect(command).toContain("http://localhost:8181/api/tokens");
    expect(command).toContain("http://localhost:8181/api/nginx/certificates");
    expect(result.content[0].text).toContain("[]");
  });

  it.each(["npmCerts", "certList"])("%s reports a login response without a token", async (tool) => {
    if (tool === "certList") mockExecSSH.mockResolvedValueOnce("__CERTBOT_NOT_INSTALLED__");
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("npm login", 65, "Nginx Proxy Manager login returned no token."));
    const result = await invoke(tool);
    expect(cmd(tool === "certList" ? 1 : 0)).toContain("exit 65");
    expect(result.content[0].text).toContain("login returned no token");
    if (tool === "npmCerts") expect(result.isError).toBe(true);
    else expect(result.content[0].text).toContain("Could not query NPM certificates");
  });
  it("npmCerts uses one SSH round trip", async () => {
    mockExecSSH.mockResolvedValueOnce('[{"id":2}]');
    const result = await handlerOf(npmCerts)({});
    expect(result.content[0].text).toBe('[{"id":2}]');
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
    expect(cmd()).toContain("/api/nginx/certificates'");
  });

  it("certList uses two round trips: certbot, then NPM login and query", async () => {
    mockExecSSH.mockResolvedValueOnce("No certificates found.").mockResolvedValueOnce('[{"id":3}]');
    const text = (await handlerOf(certList)({})).content[0].text;
    expect(mockExecSSH).toHaveBeenCalledTimes(2);
    expect(cmd(1)).toContain("/api/tokens'");
    expect(cmd(1)).toContain("/api/nginx/certificates'");
    expect(text).toContain("=== Nginx Proxy Manager Certificates ===\n[{\"id\":3}]");
  });
});

describe("certCheck", () => {
  it("defaults to port 443 and uses the host for SNI", async () => {
    mockExecSSH.mockResolvedValueOnce("subject=CN = example.org");
    await handlerOf(certCheck)({ domain: "example.org" });
    expect(cmd()).toContain("-servername 'example.org'");
    expect(cmd()).toContain("-connect 'example.org:443'");
  });

  it("keeps an explicit port", async () => {
    mockExecSSH.mockResolvedValueOnce("subject=CN = example.org");
    await handlerOf(certCheck)({ domain: "example.org:8443" });
    expect(cmd()).toContain("-connect 'example.org:8443'");
  });

  it("explains certificate retrieval failures and retains the diagnostic", async () => {
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("openssl x509", 1, "Could not read certificate"));
    const result = await handlerOf(certCheck)({ domain: "example.org" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Could not retrieve certificate for example.org");
    expect(result.content[0].text).toContain("Could not read certificate");
  });

  it("preserves connection failures without mislabeling them as certificate errors", async () => {
    mockExecSSH.mockRejectedValueOnce(new Error("SSH authentication failed"));
    const result = await handlerOf(certCheck)({ domain: "example.org" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("SSH authentication failed");
  });
});

describe("systemdServices", () => {
  it("returns an inactive unit's status as a successful read", async () => {
    const status = "backup.service\n   Active: inactive (dead)";
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("systemctl status", 3, status));
    const result = await handlerOf(systemdServices)({ unit: "backup.service", node: "lab" });
    expect(result.isError).not.toBe(true);
    expect(result.content[0].text).toBe(status);
    expect(mockExecSSH.mock.calls[0][1]).toBe("lab");
  });

  it.each([1, 4])("keeps exit %i for a requested unit as an error", async (code) => {
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("systemctl status", code, "status unavailable"));
    expect((await handlerOf(systemdServices)({ unit: "missing.service" })).isError).toBe(true);
  });

  it.each([
    [{}, "systemctl list-units --type='service' --no-pager 2>&1"],
    [{ state: "failed" }, "systemctl list-units --type='service' --state='failed' --no-pager 2>&1"],
    [{ type: "socket", state: "all" }, "systemctl list-units --type='socket' --all --no-pager 2>&1"],
    [{ type: "timer" }, "systemctl list-timers --all --no-pager 2>&1"],
    [{ type: "timer", state: "failed" }, "systemctl list-timers --state='failed' --no-pager 2>&1"],
    [{ unit: "restic-backup.timer", state: "failed" }, "systemctl status --no-pager -- 'restic-backup.timer' 2>&1"],
  ])("builds the command for %j", async (args, expected) => {
    mockExecSSH.mockResolvedValueOnce("ok");
    await invoke("systemdServices", args);
    expect(cmd()).toBe(expected);
  });

  it("rejects a unit name outside the systemd character set", async () => {
    await expect(invoke("systemdServices", { unit: "x'; reboot; '" })).rejects.toThrow(/Unit names/);
  });

  it("does not suppress exit 3 when listing units", async () => {
    mockExecSSH.mockRejectedValueOnce(failed(3));
    expect((await handlerOf(systemdServices)({})).isError).toBe(true);
  });
});

describe("inventorySync", () => {
  it("passes messages through when the inventory or Tailscale is missing", async () => {
    const h = handlerOf(inventorySync);
    mockExecSSH.mockResolvedValueOnce("Inventory file not found at /etc/ansible/hosts. Set HOMELAB_ANSIBLE_INVENTORY to the correct path.");
    expect((await h({ source: "ansible" })).content[0].text).toBe(
      "=== Ansible Inventory (/etc/ansible/hosts) ===\nInventory file not found at /etc/ansible/hosts. Set HOMELAB_ANSIBLE_INVENTORY to the correct path.",
    );
    mockExecSSH.mockResolvedValueOnce("Tailscale is not installed or not in PATH.");
    expect((await h({ source: "tailscale" })).content[0].text).toBe("=== Tailscale Peers ===\nTailscale is not installed or not in PATH.");
  });

  it("diffs an INI inventory against HOMELAB_NODES and suggests entries", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local" }, old: { host: "192.0.2.9" } });
    mockExecSSH.mockResolvedValueOnce(
      "__INVENTORY_TEXT__\n[pis]\nraspberrypi ansible_host=raspberrypi.local\nnas.local\n\n[pis:vars]\nansible_user=pi\n[media]\nmedia1 ansible_host=192.0.2.20 # box\n",
    );
    const text = (await handlerOf(inventorySync)({ source: "ansible" })).content[0].text;
    expect(cmd()).toContain("ansible-inventory -i '/etc/ansible/hosts' --list");
    expect(text).toContain("Discovered 3 host(s); 3 node(s) in the registry.");
    expect(text).toContain("Matched (2):\n  nas.local = nas (nas.local)\n  raspberrypi (raspberrypi.local) = default (raspberrypi.local)");
    expect(text).toContain("Not in HOMELAB_NODES (1):\n  media1 (192.0.2.20)");
    expect(text).toContain("In the registry but not found here (1):\n  old (192.0.2.9)");
    expect(text).toContain('"media1": {\n    "host": "192.0.2.20",\n    "user": "pi",\n    "keyPath": "~/.ssh/id_ed25519"\n  }');
  });

  it("reads ansible-inventory JSON when it is available, on the node's inventory path", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({
      lab: { host: "lab.local", env: { HOMELAB_ANSIBLE_INVENTORY: "/srv/ansible/hosts" } },
    });
    mockExecSSH.mockResolvedValueOnce(
      "__INVENTORY_JSON__\n" +
        JSON.stringify({ _meta: { hostvars: { lab: { ansible_host: "lab.local" } } }, all: { children: ["pis"] }, pis: { hosts: ["lab", "pi2"] } }),
    );
    const text = (await handlerOf(inventorySync)({ source: "ansible", node: "lab" })).content[0].text;
    expect(cmd()).toContain("cat '/srv/ansible/hosts'");
    expect(text).toContain("=== Ansible Inventory (/srv/ansible/hosts) ===");
    expect(text).toContain("  lab (lab.local) = lab (lab.local)");
    expect(text).toContain("Not in HOMELAB_NODES (1):\n  pi2");
  });

  it("diffs Tailscale peers and notes a logged-out daemon", async () => {
    mockExecSSH.mockResolvedValueOnce(
      "__INVENTORY_JSON__\n" +
        JSON.stringify({
          BackendState: "NeedsLogin",
          Self: { HostName: "raspberrypi", TailscaleIPs: ["100.64.0.1"], Online: true },
          Peer: { k1: { HostName: "laptop", TailscaleIPs: ["100.64.0.2", "fd7a::2"], Online: false } },
        }),
    );
    const text = (await handlerOf(inventorySync)({ source: "tailscale" })).content[0].text;
    expect(cmd()).toContain("tailscale status --json");
    expect(text).toContain("Tailscale state: NeedsLogin");
    expect(text).toContain("raspberrypi (100.64.0.1) = default (raspberrypi.local)");
    expect(text).toContain("  laptop (100.64.0.2, offline)");
  });
});

describe("command guard and free-text arguments", () => {
  const words = ["halt", "poweroff", "shutdown -h"];
  const cases: Array<[string, (word: string) => Record<string, unknown>]> = [
    ["adguardQueryLog", (w) => ({ search: w })],
    ["ntfySend", (w) => ({ topic: "ops", message: `NAS will ${w} at 2am`, title: w })],
    ["systemdServices", (w) => ({ unit: `systemd-${w.split(" ")[0]}.service` })],
    ["journalLogs", (w) => ({ unit: `${w.split(" ")[0]}.target` })],
    ["alertSilence", (w) => ({ action: "create", matchers: [{ name: "alertname", value: "NodeDown" }], comment: `planned ${w} of the NAS`, confirm: true })],
  ];
  it.each(cases.flatMap(([tool, args]) => words.map((w) => [tool, w, args(w)] as const)))(
    "%s with %j passes assertCommandSafe",
    async (tool, _word, args) => {
      const { assertCommandSafe } = await vi.importActual<typeof import("../../utils/ssh-api.js")>("../../utils/ssh-api.js");
      mockExecSSH.mockResolvedValue('{"silenceID":"x"}');
      await invoke(tool, args);
      expect(mockExecSSH).toHaveBeenCalled();
      for (const call of mockExecSSH.mock.calls) expect(() => assertCommandSafe(String(call[0]))).not.toThrow();
    },
  );
});

describe("logSearch", () => {
  it("passes the pattern as data so the command guard allows words like poweroff", async () => {
    const { assertCommandSafe } = await vi.importActual<typeof import("../../utils/ssh-api.js")>("../../utils/ssh-api.js");
    mockExecSSH.mockResolvedValue("");
    for (const args of [{ pattern: "poweroff" }, { pattern: "system halt", service: "web" }]) {
      mockExecSSH.mockClear();
      await handlerOf(logSearch)(args);
      expect(() => assertCommandSafe(cmd())).not.toThrow();
      expect(cmd()).toContain(Buffer.from(args.pattern).toString("base64"));
      expect(cmd()).toContain('grep -iE -e "$pat"');
      if (!("service" in args)) {
        expect(cmd()).toContain("docker ps -a --format");
        expect(cmd()).toContain('xargs -P "$(nproc 2>/dev/null || echo 2)"');
        expect(cmd()).toContain('while read -r name');
      }
    }
  });

  it("reports an error for a container that does not exist", async () => {
    mockExecSSH.mockRejectedValueOnce(new CommandFailedError("docker", 1, "No such container: grafanna"));
    const result = await handlerOf(logSearch)({ pattern: "timeout", service: "grafanna" });
    expect(cmd().startsWith(
      "docker inspect --type container -f . -- 'grafanna' >/dev/null 2>&1 || { printf 'No such container: %s\\n' 'grafanna' >&2; exit 1; }; ",
    )).toBe(true);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("No such container: grafanna");
    expect(result.content[0].text).not.toContain("No matches found");
  });
});

describe("backupRun", () => {
  it("runs the node's HOMELAB_BACKUP_SCRIPT", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({
      nas: { host: "nas.local", env: { HOMELAB_BACKUP_SCRIPT: "/srv/scripts/restic-backup.sh" } },
    });
    mockExecSSH.mockResolvedValueOnce("done");
    await handlerOf(backupRun)({ node: "nas", confirm: true });
    expect(cmd()).toContain("sudo test -x '/srv/scripts/restic-backup.sh'");
    expect(cmd()).toContain("out=$(sudo '/srv/scripts/restic-backup.sh' 2>&1)");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
  });

  it("rejects a relative or unusual script path without running anything", async () => {
    process.env.HOMELAB_BACKUP_SCRIPT = "backup.sh; id";
    try {
      const result = await handlerOf(backupRun)({ confirm: true });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("HOMELAB_BACKUP_SCRIPT must be an absolute path");
      expect(mockExecSSH).not.toHaveBeenCalled();
    } finally {
      delete process.env.HOMELAB_BACKUP_SCRIPT;
    }
  });
});

describe("certRenew", () => {
  it("renews a named certificate only when due unless force is set", async () => {
    mockExecSSH.mockResolvedValue("installed");
    await handlerOf(certRenew)({ domain: "example.org", confirm: true });
    expect(cmd(1)).toBe("sudo certbot renew --cert-name='example.org' 2>&1");
    mockExecSSH.mockClear();
    await handlerOf(certRenew)({ domain: "example.org", force: true, confirm: true });
    expect(cmd(1)).toBe("sudo certbot renew --cert-name='example.org' --force-renewal 2>&1");
  });
});

describe("adguardFilterToggle", () => {
  const status = JSON.stringify({
    filters: [
      { url: "https://lists.example/ads.txt", name: "Ads", enabled: true },
      { url: "https://lists.example/old.txt", name: "Old", enabled: false },
    ],
    whitelist_filters: [{ url: "https://lists.example/allow.txt", name: "Allow", enabled: true }],
  });

  it("looks the filter up by URL and posts set_url with the new state", async () => {
    mockExecSSH.mockResolvedValueOnce(status).mockResolvedValueOnce("OK");
    const result = await handlerOf(adguardFilterToggle)({
      url: "https://lists.example/ads.txt",
      enabled: false,
      confirm: true,
    });
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain('Filter "Ads" (https://lists.example/ads.txt) disabled.');
    expect(cmd(0)).toContain("/control/filtering/status");
    expect(cmd(1)).toContain("/control/filtering/set_url");
    expect(input(1)).toContain('"enabled":false');
    expect(input(1)).toContain('"whitelist":false');
  });

  it("handles allowlist filters", async () => {
    mockExecSSH.mockResolvedValueOnce(status).mockResolvedValueOnce("OK");
    await handlerOf(adguardFilterToggle)({ url: "https://lists.example/allow.txt", enabled: false, confirm: true });
    expect(input(1)).toContain('"whitelist":true');
  });

  it("does nothing when the filter is already in the requested state", async () => {
    mockExecSSH.mockResolvedValueOnce(status);
    const result = await handlerOf(adguardFilterToggle)({
      url: "https://lists.example/old.txt",
      enabled: false,
      confirm: true,
    });
    expect(result.content[0].text).toContain("already disabled");
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
  });

  it("reports an unknown URL", async () => {
    mockExecSSH.mockResolvedValueOnce(status);
    const result = await handlerOf(adguardFilterToggle)({
      url: "https://lists.example/missing.txt",
      enabled: true,
      confirm: true,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("homelab_adguardFilters");
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
  });

  it("quotes the payload so filter names with quotes stay intact", () => {
    const payload = buildSetUrlPayload({ url: "u", name: "Bob's list", enabled: true }, false, false);
    expect(String(sh`${payload}`)).toBe(`'${payload.replace(/'/g, "'\\''")}'`);
    expect(String(sh`${"a'b"}`)).toBe("'a'\\''b'");
  });
});

describe("composePull", () => {
  it("discovers compose files and uses the shared long timeout on the target node", async () => {
    mockExecSSH.mockResolvedValueOnce("pulled");
    const result = await invoke("composePull", { node: "nas" });
    expect(cmd()).toContain("for f in compose.");
    expect(cmd()).toContain("for f in compose.*.yml;");
    expect(cmd()).toContain('docker compose "$@" pull 2>&1');
    expect(mockExecSSH.mock.calls[0].slice(1)).toEqual(["nas", { timeoutMs: TIMEOUTS.long }]);
    expect(result.content[0].text).toContain("pulled");
  });
  it("pulls a stack's services without requiring compose.base.yml", async () => {
    mockExecSSH.mockResolvedValueOnce("pulled");
    await handlerOf(composePull)({ stacks: ["compose.apps.yml"] });
    const command = cmd();
    expect(command).not.toMatch(/docker compose -f compose\.base\.yml -f compose\.apps\.yml pull/);
    expect(command).toContain("if [ -f compose.base.yml ]; then");
    expect(command).toContain("else services=$(docker compose -f 'compose.apps.yml' config --services)");
    expect(command).toContain('docker compose "$@" pull $services 2>&1; }; rc=$?');
    expect(mockExecSSH.mock.calls[0][2]).toEqual({ timeoutMs: 1_800_000 });
  });

  it("uses HOMELAB_COMPOSE_FILES as the project for a stack pull", async () => {
    process.env.HOMELAB_COMPOSE_FILES = "compose.apps.yml";
    mockExecSSH.mockResolvedValueOnce("pulled");
    await handlerOf(composePull)({ stacks: ["compose.apps.yml"] });
    expect(cmd()).toContain("set -- -f 'compose.apps.yml'");
  });

  it("applies the same stack-name validation as composeUp", async () => {
    const result = await handlerOf(composePull)({ stacks: ["a.yml;reboot"] });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Invalid stack file/);
    expect(mockExecSSH).not.toHaveBeenCalled();
  });

  it("pulls the whole project when no stacks are given", async () => {
    mockExecSSH.mockResolvedValueOnce("pulled");
    await handlerOf(composePull)({});
    expect(cmd()).toContain('docker compose "$@" pull 2>&1; }; rc=$?');
  });
});

describe("composePs", () => {
  it("lists containers across the configured compose files", async () => {
    process.env.HOMELAB_COMPOSE_FILES = "compose.base.yml,compose.apps.yml";
    mockExecSSH.mockResolvedValueOnce("NAME STATUS PORTS");
    const result = await handlerOf(composePs)({});
    expect(result.content[0].text).toContain("NAME");
    expect(cmd()).toContain("set -- -f 'compose.base.yml' -f 'compose.apps.yml'; docker compose \"$@\" ps");
  });
});

describe("AdGuard DNS rewrites", () => {
  it.each(["add", "delete"])("previews %s without sending a request or exposing credentials", async (action) => {
    vi.stubEnv("HOMELAB_ADGUARD_PASSWORD", "it's-a-secret");
    for (const confirm of [false, undefined]) {
      const result = await rawHandlerOf(adguardRewriteSet)({ action, domain: "service.home.lab", answer: "192.0.2.1", confirm });
      expect(result.content[0].text).toContain("Preview (nothing was run)");
      expect(result.content[0].text).toContain(`/control/rewrite/${action}`);
      expect(result.content[0].text).toContain("(input: credentials, not shown; body {");
      expect(result.content[0].text).not.toContain("s-a-secret");
    }
    expect(mockExecSSH).not.toHaveBeenCalled();
  });

  it.each(["[]", '[{"domain":"service.home.lab","answer":"192.0.2.1","enabled":true}]'])(
    "lists rewrite entries, including empty lists", async (body) => {
      mockExecSSH.mockResolvedValueOnce(body);
      const result = await handlerOf(adguardRewrites)({});
      expect(cmd()).toContain("/control/rewrite/list'");
      expect(result.content[0].text).toBe(body);
      expect(result.isError).toBeUndefined();
    },
  );

  it.each(["<html>login</html>", "{}", '[{"domain":"missing-answer.lab"}]', "[output truncated: kept last 10 of 100 bytes]\n[]"])(
    "reports malformed or truncated lists", async (body) => {
      mockExecSSH.mockResolvedValueOnce(body);
      expect((await handlerOf(adguardRewrites)({})).isError).toBe(true);
    },
  );

  it.each([["add", "200"], ["delete", "204"]])("posts only the exact domain/answer pair for %s", async (action, status) => {
    mockExecSSH.mockResolvedValueOnce(status);
    const result = await handlerOf(adguardRewriteSet)({ action, domain: "*.home.lab", answer: "2001:db8::1", confirm: true });
    expect(cmd()).toContain("-o /dev/null -w '%{http_code}'");
    expect(cmd()).toContain("-X POST -H 'Content-Type: application/json'");
    expect(cmd()).toContain("curl -q -sf ");
    expect(input().split("\n")[1]).toBe('{"domain":"*.home.lab","answer":"2001:db8::1"}');
    expect(cmd()).toContain(`/control/rewrite/${action}'`);
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain(action === "add" ? "added" : "deleted");
  });

  it("reports HTTP redirects without claiming a rewrite was added", async () => {
    mockExecSSH.mockResolvedValueOnce("307");
    const result = await handlerOf(adguardRewriteSet)({ action: "add", domain: "service.home.lab", answer: "192.0.2.1", confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HTTP 307");
    expect(result.content[0].text).toContain("HTTPS");
    expect(result.content[0].text).not.toContain(" added.");
  });

  it("reports an error when the command returns no HTTP status", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    const result = await handlerOf(adguardRewriteSet)({ action: "delete", domain: "service.home.lab", answer: "192.0.2.1", confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("successful HTTP status");
    expect(result.content[0].text).not.toContain(" deleted.");
  });

  it("uses node-specific credentials and port for both tools", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local", env: {
      HOMELAB_ADGUARD_PORT: "8081", HOMELAB_ADGUARD_USER: "dns", HOMELAB_ADGUARD_PASSWORD: "node-password",
    } } });
    mockExecSSH.mockResolvedValueOnce("[]").mockResolvedValueOnce("200");
    await handlerOf(adguardRewrites)({ node: "nas" });
    await handlerOf(adguardRewriteSet)({ node: "nas", action: "delete", domain: "service.home.lab", answer: "192.0.2.1", confirm: true });
    for (const [command, node, options] of mockExecSSH.mock.calls) {
      expect(node).toBe("nas");
      expect(command).toContain("http://localhost:8081/control/rewrite/");
      expect((options as { stdin: string }).stdin).toMatch(/^user = "dns:node-password"\n/);
    }
  });

  it.each([adguardRewrites, adguardRewriteSet])("reports HTTP authentication failures without success", async (register) => {
    mockExecSSH.mockRejectedValueOnce(failed(22));
    const result = await handlerOf(register)({ action: "add", domain: "service.home.lab", answer: "192.0.2.1", confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HOMELAB_ADGUARD_PASSWORD");
    expect(result.content[0].text).not.toContain(" added.");
  });
});

describe("HTTP service handlers", () => {
  it("adguardFilters returns the authenticated filter list", async () => {
    mockExecSSH.mockResolvedValueOnce('{"filters":[]}');
    const result = await invoke("adguardFilters");
    expect(cmd()).toBe("curl -q -sf -K -  'http://localhost:3000/control/filtering/status'");
    expect(input()).toBe('user = "admin:admin"\n');
    expect(result.content[0].text).toBe('{"filters":[]}');
  });

  it("alertList sends Alertmanager's suppression flags", async () => {
    mockExecSSH.mockResolvedValueOnce("[]");
    const result = await invoke("alertList", { state: "suppressed", node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith("curl -sf 'http://localhost:9093/api/v2/alerts?active=false&silenced=true&inhibited=true&unprocessed=false'", "nas");
    expect(result.content[0].text).toBe("[]");
  });

  it("speedtestResults uses the configured node port and explains connection failure", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local", env: {
      HOMELAB_SPEEDTEST_PORT: "18765", HOMELAB_SPEEDTEST_TOKEN: "test-token",
    } } });
    mockExecSSH.mockRejectedValueOnce(failed(7));
    const result = await invoke("speedtestResults", { node: "nas" });
    expect(cmd()).toContain("http://localhost:18765/");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Could not connect to Speedtest Tracker on port 18765");
  });

  it("ntfyTopics uses configured topics, a node-specific port and the default time window", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local", env: {
      HOMELAB_NTFY_TOPICS: "alerts, backups", HOMELAB_NTFY_PORT: "8088",
    } } });
    mockExecSSH.mockResolvedValueOnce("");
    const result = await invoke("ntfyTopics", { node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith("curl -sf 'http://localhost:8088/alerts,backups/json?since=1h&poll=1'", "nas");
    expect(result.content[0].text).toBe("No recent messages found.");
  });
});

describe("ntfySend", () => {
  it("publishes a quoted body with optional headers and reports empty success output", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    const result = await invoke("ntfySend", { topic: "alerts", message: "Pi's backup finished", title: "Backup", priority: "high", tags: "white_check_mark", node: "nas" });
    expect(cmd()).toContain("--data-binary @-");
    expect(cmd()).toContain("-H 'Title: Backup' -H 'Priority: high' -H 'Tags: white_check_mark'");
    expect(cmd()).toContain("'http://localhost:8080/alerts'");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
    expect(result.content[0].text).toBe("Notification sent to topic 'alerts'.");
  });

  it("omits optional headers and returns the service response", async () => {
    mockExecSSH.mockResolvedValueOnce('{"id":"message-id"}');
    const result = await invoke("ntfySend", { topic: "alerts", message: "ready" });
    expect(cmd()).not.toContain("-H ");
    expect(result.content[0].text).toBe('{"id":"message-id"}');
  });

  it("maps connection failures through the real HTTP error helper", async () => {
    mockExecSSH.mockRejectedValueOnce(failed(7));
    const result = await invoke("ntfySend", { topic: "alerts", message: "ready" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Could not connect to Ntfy on port 8080");
    expect(result.content[0].text).toContain("HOMELAB_NTFY_PORT");
  });
});

describe("OS and log handlers", () => {
  it("aptHistory applies its default limit and reports no entries", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    const result = await invoke("aptHistory");
    expect(cmd()).toContain("history.log.*.gz");
    expect(cmd()).toContain("| tac |");
    expect(cmd()).toMatch(/\| tail -n 50$/);
    expect(result.content[0].text).toBe("No apt history entries found.");
  });

  it.each(["", "curl/stable 8.0 arm64 [upgradable from: 7.0]"])("aptUpgradable handles output %j", async (output) => {
    mockExecSSH.mockResolvedValueOnce(output);
    const result = await invoke("aptUpgradable", { node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith("apt list --upgradable 2>/dev/null | sed '/^Listing/d'", "nas");
    expect(result.content[0].text).toBe(output || "All packages are up to date.");
  });

  it.each([undefined, "sshd"])("fail2banStatus selects jail %j", async (jail) => {
    mockExecSSH.mockResolvedValueOnce("Currently banned: 0");
    const result = await invoke("fail2banStatus", { jail, node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith(`sudo fail2ban-client status${jail ? " 'sshd'" : ""} 2>&1`, "nas");
    expect(result.content[0].text).toBe("Currently banned: 0");
  });

  it("openPorts returns the listening sockets and retains command-failure diagnostics", async () => {
    mockExecSSH.mockResolvedValueOnce("LISTEN 0 128 *:22").mockRejectedValueOnce(new CommandFailedError("ss", 1, "sudo: a password is required"));
    expect((await invoke("openPorts", { node: "nas" })).content[0].text).toBe("LISTEN 0 128 *:22");
    expect(mockExecSSH).toHaveBeenCalledWith("sudo ss -tlnp 2>&1", "nas");
    const result = await invoke("openPorts");
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("sudo: a password is required");
    expect(result.content[0].text).toContain("Suggestion: The command failed");
  });

  it("serviceLogs converts days and applies the default line limit", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    const result = await invoke("serviceLogs", { service: "grafana", since: "7d", node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith("docker logs --tail 50 --since '168h' -- 'grafana' 2>&1", "nas");
    expect(result.content[0].text).toBe("No logs found for grafana.");
  });

  it.each([["30m", "-30m"], ["2026-11-23T00:00:00Z", "2026-11-23 00:00:00 UTC"]])("journalLogs converts %s and preserves priority zero", async (since, expected) => {
    mockExecSSH.mockResolvedValueOnce("");
    const result = await invoke("journalLogs", { unit: "sshd", priority: 0, since, node: "nas" });
    expect(mockExecSSH).toHaveBeenCalledWith(`journalctl --no-pager -n 50 --unit='sshd' --priority 0 --since='${expected}'`, "nas");
    expect(result.content[0].text).toBe("No journal entries matched the filters.");
  });

  it("kernelInfo preserves labelled kernel output", async () => {
    const output = "=== Kernel ===\nLinux\n=== Boot Parameters ===\nquiet";
    mockExecSSH.mockResolvedValueOnce(output);
    const result = await invoke("kernelInfo", { node: "nas" });
    expect(cmd()).toContain("uname -a");
    expect(cmd()).toContain("/var/run/reboot-required");
    expect(cmd()).toContain("ls -1 /lib/modules");
    expect(cmd()).toContain("cat /proc/cmdline");
    expect(cmd()).toContain("lsmod | head -31");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
    expect(result.content[0].text).toBe(output);
  });

  it("networkInfo probes interfaces, routing, DNS and optional Tailscale", async () => {
    mockExecSSH.mockResolvedValueOnce("=== Default Gateway ===\nNo default route");
    const result = await invoke("networkInfo", { node: "nas" });
    expect(cmd()).toContain("ip -4 addr show");
    expect(cmd()).toContain("ip route show default");
    expect(cmd()).toContain("/etc/resolv.conf");
    expect(cmd()).toContain("command -v tailscale");
    expect(mockExecSSH.mock.calls[0][1]).toBe("nas");
    expect(result.content[0].text).toContain("No default route");
  });

  it("diskUsage applies the path and depth with the shared timeout", async () => {
    mockExecSSH.mockResolvedValueOnce("=== Filesystem ===\n/dev/root 10G");
    const result = await invoke("diskUsage", { path: "/srv", depth: 2, node: "nas" });
    expect(cmd()).toContain("df -h");
    expect(cmd()).toContain("sudo du -x -h --max-depth=2 -- '/srv'");
    expect(cmd()).toContain("docker system df");
    expect(mockExecSSH.mock.calls[0].slice(1)).toEqual(["nas", { timeoutMs: TIMEOUTS.medium }]);
    expect(result.content[0].text).toContain("/dev/root 10G");
  });
});

describe("containerScan", () => {
  it("does not scan when Trivy is missing", async () => {
    mockExecSSH.mockResolvedValueOnce("missing");
    const result = await invoke("containerScan");
    expect(mockExecSSH).toHaveBeenCalledTimes(1);
    expect(cmd()).toContain("command -v trivy");
    expect(result.content[0].text).toContain("Trivy is not installed");
  });

  it("scans the selected image with distinct severities and the long timeout", async () => {
    mockExecSSH.mockResolvedValueOnce("installed").mockResolvedValueOnce("No vulnerabilities found");
    const result = await invoke("containerScan", { image: "nginx:latest", severity: ["LOW", "HIGH", "LOW"], node: "nas" });
    expect(mockExecSSH.mock.calls[1]).toEqual(["trivy image --quiet --severity 'LOW,HIGH' --format table -- 'nginx:latest' 2>&1", "nas", { timeoutMs: TIMEOUTS.long }]);
    expect(result.content[0].text).toBe("No vulnerabilities found");
  });

  it("summarizes every running image as counts per severity", async () => {
    mockExecSSH
      .mockResolvedValueOnce("installed")
      .mockResolvedValueOnce(
        "=== grafana/grafana:11.3.0 ===\n      2 CRITICAL\n      5 HIGH\n=== pihole:latest ===\n=== bad:1 ===\nerror:\nFATAL unable to find the image\n",
      );
    const result = await invoke("containerScan");
    expect(cmd(1)).toContain("--format template --template '{{range .}}{{range .Vulnerabilities}}{{println .Severity}}{{end}}{{end}}'");
    expect(cmd(1)).toContain("uniq -c");
    expect(result.content[0].text).toBe(
      "3 image(s), 7 finding(s).\ngrafana/grafana:11.3.0: CRITICAL 2, HIGH 5\npihole:latest: none\n" +
        "bad:1: scan failed: FATAL unable to find the image\nCall again with image set for the full table of one image.",
    );
  });

  it.skipIf(!!spawnSync("sh", ["-c", "true"]).error || process.platform === "win32")(
    "the summary script counts severities and reports trivy failures",
    async () => {
      const { summaryScanCommand } = await import("../containerScan.js");
      const stubs = [
        "docker() { printf 'a:1\\nb:2\\na:1\\n'; }",
        'trivy() { for last; do :; done; if [ "$last" = b:2 ]; then echo "FATAL boom" >&2; return 1; fi; printf "HIGH\\nCRITICAL\\nHIGH\\n\\n"; }',
      ].join("; ");
      const r = spawnSync("sh", ["-c", `${stubs}; ${summaryScanCommand("HIGH,CRITICAL")}`], { encoding: "utf8" });
      expect(r.stdout).toBe("=== a:1 ===\n      1 CRITICAL\n      2 HIGH\n=== b:2 ===\nerror:\nFATAL boom\n");
    },
  );
});

describe("aptUpgradable", () => {
  const APT = "apt list --upgradable 2>/dev/null";
  const noShell = !!spawnSync("sh", ["-c", "true"]).error;

  // apt prints only "Listing..." when nothing is upgradable; grep -v would exit 1 there.
  it.skipIf(noShell)("builds a filter that exits 0 when apt lists nothing", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    await invoke("aptUpgradable");
    const filter = cmd().slice(APT.length);
    const empty = spawnSync("sh", ["-c", `printf 'Listing...\\n'${filter}`], { encoding: "utf8" });
    expect(empty.status).toBe(0);
    expect(empty.stdout).toBe("");
    const one = spawnSync("sh", ["-c", `printf 'Listing...\\nvim/stable 2:9.1 arm64 [upgradable from: 2:9.0]\\n'${filter}`], { encoding: "utf8" });
    expect(one.status).toBe(0);
    expect(one.stdout).toBe("vim/stable 2:9.1 arm64 [upgradable from: 2:9.0]\n");
  });

  it('node: "all" with every node current reports every node as responding', async () => {
    mockExecSSH.mockResolvedValueOnce("").mockResolvedValueOnce("");
    const result = await invoke("aptUpgradable", { node: "all" });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(
      "2 of 2 nodes responded.\n\n" +
        "=== default (raspberrypi.local) ===\nAll packages are up to date.\n\n" +
        "=== nas (nas.local) ===\nAll packages are up to date.",
    );
  });
});
