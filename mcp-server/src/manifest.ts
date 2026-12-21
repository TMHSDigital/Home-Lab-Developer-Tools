import { TOOLS } from "./tool-registry.js";

/**
 * mcp-tools.json (the tool catalog the Pages site renders) is generated from
 * the tool sources: each entry's description is the one the tool registers.
 * Regenerate with `npm run gen:manifest`; registration.test.ts fails when
 * the committed file is stale.
 */

/** Catalog sections, in the order the site lists them. */
export const CATEGORY_ORDER = [
  "Inventory & Nodes",
  "Connectivity & Diagnostics",
  "Raspberry Pi",
  "System & Security",
  "Docker & Compose",
  "Backups",
  "TLS & Reverse Proxy",
  "Monitoring",
  "AdGuard Home",
  "Notifications",
] as const;

export type ToolCategory = (typeof CATEGORY_ORDER)[number];

/** The catalog section of every tool, keyed by its file name. */
export const TOOL_CATEGORIES: Record<string, ToolCategory> = {
  adguardFilterToggle: "AdGuard Home",
  adguardFilters: "AdGuard Home",
  adguardQueryLog: "AdGuard Home",
  adguardRewriteSet: "AdGuard Home",
  adguardRewrites: "AdGuard Home",
  adguardStats: "AdGuard Home",
  alertList: "Monitoring",
  alertSilence: "Monitoring",
  alertSilences: "Monitoring",
  aptHistory: "System & Security",
  aptUpdate: "System & Security",
  aptUpgradable: "System & Security",
  backupCheck: "Backups",
  backupDiff: "Backups",
  backupForget: "Backups",
  backupList: "Backups",
  backupRestore: "Backups",
  backupRun: "Backups",
  backupStatus: "Backups",
  certCheck: "TLS & Reverse Proxy",
  certList: "TLS & Reverse Proxy",
  certRenew: "TLS & Reverse Proxy",
  composeConfig: "Docker & Compose",
  composeDown: "Docker & Compose",
  composePs: "Docker & Compose",
  composePull: "Docker & Compose",
  composeUp: "Docker & Compose",
  containerInspect: "Docker & Compose",
  containerScan: "Docker & Compose",
  diagnostics: "Connectivity & Diagnostics",
  diskUsage: "System & Security",
  dockerPrune: "Docker & Compose",
  fail2banStatus: "System & Security",
  grafanaImport: "Monitoring",
  grafanaSnapshot: "Monitoring",
  healthCheck: "Connectivity & Diagnostics",
  inventorySync: "Inventory & Nodes",
  journalLogs: "Docker & Compose",
  kernelInfo: "System & Security",
  logSearch: "Docker & Compose",
  networkInfo: "System & Security",
  nodeExec: "Inventory & Nodes",
  nodeList: "Inventory & Nodes",
  nodeStatus: "Inventory & Nodes",
  npmCerts: "TLS & Reverse Proxy",
  npmProxyHosts: "TLS & Reverse Proxy",
  ntfySend: "Notifications",
  ntfyTopics: "Notifications",
  openPorts: "System & Security",
  piReboot: "Raspberry Pi",
  piStatus: "Raspberry Pi",
  prometheusQuery: "Monitoring",
  serviceHealth: "Docker & Compose",
  serviceLogs: "Docker & Compose",
  serviceRestart: "Docker & Compose",
  speedtestResults: "Monitoring",
  sshTest: "Connectivity & Diagnostics",
  systemdControl: "System & Security",
  systemdServices: "System & Security",
  ufwStatus: "System & Security",
  uptimeKumaStatus: "Monitoring",
  volumeBackup: "Backups",
};

/** Each tool's registered name and description. */
export function registeredTools(): Array<{ file: string; name: string; description: string }> {
  const out: Array<{ file: string; name: string; description: string }> = [];
  for (const [file, register] of Object.entries(TOOLS)) {
    register({
      registerTool: (name: string, config: { description: string }) => {
        out.push({ file, name, description: config.description });
      },
    } as never);
  }
  return out;
}

/** The mcp-tools.json text: one entry per line, grouped by category, sorted by name. */
export function buildManifest(): string {
  const entries = registeredTools().map((t) => {
    const category = TOOL_CATEGORIES[t.file];
    if (!category) throw new Error(`No catalog category for ${t.name}: add it to TOOL_CATEGORIES in src/manifest.ts`);
    return { name: t.name, description: t.description, category };
  });
  entries.sort(
    (a, b) =>
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.name.localeCompare(b.name),
  );
  return `[\n${entries.map((e) => `  ${JSON.stringify(e)}`).join(",\n")}\n]\n`;
}
