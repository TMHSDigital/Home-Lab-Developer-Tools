import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { register as grafanaImport } from "../grafanaImport.js";
import { register as npmCerts } from "../npmCerts.js";
import { register as adguardFilterToggle } from "../adguardFilterToggle.js";
import { register as sshTest } from "../sshTest.js";
import { register as piReboot } from "../piReboot.js";
import { register as backupStatus } from "../backupStatus.js";
import { register as serviceHealth } from "../serviceHealth.js";
import { register as healthCheck } from "../healthCheck.js";
import { register as adguardRewrites } from "../adguardRewrites.js";
import { register as adguardRewriteSet } from "../adguardRewriteSet.js";
import { register as nodeList } from "../nodeList.js";
import { handlerOf } from "./helpers/capture.js";
import { TOOLS } from "../../tool-registry.js";

/**
 * HOMELAB_DRY_RUN with the real execSSH: no tool may report success, a
 * parsed result or an authentication failure; each describes the command it
 * would have run.
 */

const ENV = ["HOMELAB_DRY_RUN", "HOMELAB_PI_HOST", "HOMELAB_NODES"];

beforeEach(() => {
  process.env.HOMELAB_DRY_RUN = "true";
  process.env.HOMELAB_PI_HOST = "raspberrypi.local";
  delete process.env.HOMELAB_NODES;
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of ENV) delete process.env[k];
});

describe("dry-run mode", () => {
  it.each([adguardRewrites, adguardRewriteSet])("masks AdGuard credentials in dry-run output", async (register) => {
    const saved = process.env.HOMELAB_ADGUARD_PASSWORD;
    process.env.HOMELAB_ADGUARD_PASSWORD = "it's-a-secret";
    try {
      const result = await handlerOf(register)({ action: "delete", domain: "service.home.lab", answer: "192.0.2.1", confirm: true });
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain("-u '****'");
      expect(result.content[0].text).not.toContain("s-a-secret");
      expect(result.content[0].text).toContain("Nothing was run (HOMELAB_DRY_RUN)");
      expect(result.content[0].text).not.toContain(" deleted.");
    } finally {
      if (saved === undefined) delete process.env.HOMELAB_ADGUARD_PASSWORD;
      else process.env.HOMELAB_ADGUARD_PASSWORD = saved;
    }
  });

  it.each([
    ["adguardRewrites", adguardRewrites, {}, "/control/rewrite/list"],
    ["adguardRewriteSet", adguardRewriteSet, { action: "add", domain: "service.home.lab", answer: "192.0.2.1", confirm: true }, "/control/rewrite/add"],
    ["grafanaImport", grafanaImport, { dashboardJson: '{"title":"Pi"}', confirm: true }, "/api/dashboards/db"],
    ["npmCerts", npmCerts, {}, "/api/tokens"],
    ["adguardFilterToggle", adguardFilterToggle, { url: "https://l.example/a.txt", enabled: false, confirm: true }, "/control/filtering/status"],
    ["sshTest", sshTest, {}, "echo ok"],
    ["piReboot", piReboot, { confirm: true }, "docker ps"],
    ["backupStatus", backupStatus, {}, "snapshots --latest 5"],
    ["serviceHealth", serviceHealth, {}, "docker ps -a"],
    ["healthCheck", healthCheck, {}, "docker"],
  ] as const)("%s returns the planned command instead of a result", async (_name, register, args, fragment) => {
    const result = await handlerOf(register)({ ...args });
    const text = result.content[0].text;
    expect(result.isError).toBeUndefined();
    expect(text).toMatch(/^\[dry-run\] would execute on raspberrypi\.local: /);
    expect(text).toContain(fragment);
    expect(text).toContain("Nothing was run (HOMELAB_DRY_RUN)");
    expect(text).not.toMatch(/: OK|Reboot command sent|Check authentication|non-JSON|\[FAIL\]/);
  });

  it.each(["token", "password"])("Grafana imports redact %s credentials and keep JSON out of dry-run output", async (kind) => {
    vi.stubEnv("HOMELAB_GRAFANA_TOKEN", kind === "token" ? "secret' tail" : "");
    vi.stubEnv("HOMELAB_GRAFANA_PASSWORD", "password' tail");
    const result = await handlerOf(grafanaImport)({ dashboardJson: '{"title":"Pi","description":"private-json"}', confirm: true });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("Nothing was run");
    expect(result.content[0].text).not.toMatch(/secret|password|tail|private-json|Dashboard imported/);
  });

  it("nodeList does not report nodes as online or offline", async () => {
    const text = (await handlerOf(nodeList)({})).content[0].text;
    expect(text).toBe("default (raspberrypi.local) -- not probed (dry run)");
  });

  it("node: \"all\" fan-out shows each node's plan and is not an error", async () => {
    process.env.HOMELAB_NODES = JSON.stringify({ nas: { host: "nas.local" } });
    const result = await handlerOf(serviceHealth)({ node: "all" });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("2 of 2 nodes responded.");
    expect(result.content[0].text).toContain("=== nas (nas.local) ===\n[dry-run] would execute on nas.local: docker ps -a");
  });
});

/** Required arguments for each tool that has any; every other tool is called with {}. */
const MINIMAL_ARGS: Record<string, Record<string, unknown>> = {
  adguardFilterToggle: { url: "https://l.example/a.txt", enabled: false, confirm: true },
  adguardRewriteSet: { action: "add", domain: "service.home.lab", answer: "192.0.2.1", confirm: true },
  alertSilence: { action: "expire", id: "8e6c1b9a-6d1f-4c1e-9a43-0f5d2b7a9c10", confirm: true },
  backupDiff: { snapshotA: "abc123", snapshotB: "def456" },
  backupForget: { keepDaily: 7, confirm: true },
  backupRestore: { snapshot: "abc123", target: "/tmp/restore", confirm: true },
  backupRun: { confirm: true },
  certCheck: { domain: "example.com" },
  certRenew: { confirm: true },
  composeDown: { confirm: true },
  composeUp: { confirm: true },
  containerInspect: { service: "grafana" },
  dockerPrune: { confirm: true },
  grafanaImport: { dashboardJson: '{"title":"Pi"}', confirm: true },
  grafanaSnapshot: { dashboard: "pi-overview" },
  inventorySync: { source: "tailscale" },
  logSearch: { pattern: "error" },
  nodeExec: { node: "nas", command: "uptime", confirm: true },
  nodeStatus: { node: "nas" },
  ntfySend: { topic: "homelab", message: "hello" },
  piReboot: { confirm: true },
  prometheusQuery: { query: "up" },
  serviceLogs: { service: "grafana" },
  serviceRestart: { service: "grafana", confirm: true },
  systemdControl: { unit: "smbd", action: "restart", confirm: true },
  volumeBackup: { volume: "grafana_data", confirm: true },
};

describe("dry-run sweep", () => {
  it.each(Object.keys(TOOLS).sort())("%s plans a command with every default filled in", async (name) => {
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas.local" } }));
    const result = await handlerOf(TOOLS[name] as (server: never) => void)(MINIMAL_ARGS[name] ?? {});
    const text = result.content.map((c) => c.text).join("\n");
    expect(text, name).not.toMatch(/\bundefined\b|\[object Object\]|\bNaN\b/);
    if (text.includes("[dry-run]")) expect(text).toContain("Nothing was run (HOMELAB_DRY_RUN)");
  });
});
