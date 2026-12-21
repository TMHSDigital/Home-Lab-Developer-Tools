import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, listNodes } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { shellQuote } from "../utils/shell.js";
import { requiredPathSetting } from "../utils/path-setting.js";

const inputSchema = {
  ...nodeParam,
  source: z
    .enum(["ansible", "tailscale"])
    .describe("Discovery source: 'ansible' reads inventory file, 'tailscale' queries Tailscale peers"),
};

const JSON_MARK = "__INVENTORY_JSON__";
const TEXT_MARK = "__INVENTORY_TEXT__";

/** A host found in the inventory or on the tailnet. */
export interface Discovered {
  name: string;
  address?: string;
  online?: boolean;
}

/** Hosts from `ansible-inventory --list` JSON: every host in _meta.hostvars or a group's hosts. */
export function parseAnsibleJson(json: string): Discovered[] {
  const body = JSON.parse(json) as Record<string, { hosts?: string[]; hostvars?: Record<string, Record<string, unknown>> }>;
  const hostvars = body._meta?.hostvars ?? {};
  const names = new Set<string>(Object.keys(hostvars));
  for (const [group, value] of Object.entries(body)) {
    if (group !== "_meta") for (const h of value?.hosts ?? []) names.add(h);
  }
  return [...names].sort().map((name) => {
    const host = hostvars[name]?.ansible_host;
    return { name, address: typeof host === "string" ? host : undefined };
  });
}

/** Hosts from an INI inventory: the first word of each host line, with ansible_host when set. */
export function parseAnsibleIni(text: string): Discovered[] {
  const found = new Map<string, Discovered>();
  let inVars = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    if (line.startsWith("[")) {
      inVars = /:(vars|children)\]$/.test(line);
      continue;
    }
    if (inVars) continue;
    const [name, ...vars] = line.split(/\s+/);
    if (!name || name.includes("=")) continue;
    const host = vars.find((v) => v.startsWith("ansible_host="))?.slice("ansible_host=".length);
    found.set(name, { name, address: host ?? found.get(name)?.address });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Peers (and the node itself) from `tailscale status --json`. */
export function parseTailscale(json: string): Discovered[] {
  type Peer = { HostName?: string; DNSName?: string; TailscaleIPs?: string[]; Online?: boolean };
  const body = JSON.parse(json) as { Self?: Peer; Peer?: Record<string, Peer> };
  const peers = [...(body.Self ? [body.Self] : []), ...Object.values(body.Peer ?? {})];
  return peers
    .filter((p) => p.HostName)
    .map((p) => ({ name: p.HostName!, address: p.TailscaleIPs?.[0], online: p.Online }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const norm = (s: string) => s.toLowerCase().replace(/\.$/, "");
const shortName = (s: string) => norm(s).split(".")[0];

/** Registry nodes and discovered hosts that refer to the same machine (by name, address or short host name). */
function sameMachine(d: Discovered, node: { name: string; host: string }): boolean {
  const host = norm(node.host);
  const keys = [norm(d.name), d.address ? norm(d.address) : ""].filter(Boolean);
  return (
    keys.includes(host) ||
    norm(node.name) === norm(d.name) ||
    (/[a-z]/.test(host) && shortName(host) === shortName(d.name))
  );
}

const NODE_NAME_RE = /[^A-Za-z0-9_-]+/g;

/** Compare discovered hosts with HOMELAB_NODES and suggest entries for the missing ones. */
export function diffInventory(found: Discovered[], nodes: { name: string; host: string }[]): string {
  const matched: string[] = [];
  const missing: Discovered[] = [];
  const seen = new Set<string>();
  for (const d of found) {
    const node = nodes.find((n) => sameMachine(d, n));
    if (node) {
      matched.push(`  ${d.name}${d.address ? ` (${d.address})` : ""} = ${node.name} (${node.host})`);
      seen.add(node.name);
    } else {
      missing.push(d);
    }
  }
  const gone = nodes.filter((n) => !seen.has(n.name));
  const status = (d: Discovered) => (d.online === undefined ? "" : d.online ? ", online" : ", offline");
  const lines = [
    `Discovered ${found.length} host(s); ${nodes.length} node(s) in the registry.`,
    "",
    `Matched (${matched.length}):`,
    ...(matched.length ? matched : ["  none"]),
    "",
    `Not in HOMELAB_NODES (${missing.length}):`,
    ...(missing.length ? missing.map((d) => `  ${d.name}${d.address ? ` (${d.address}${status(d)})` : ""}`) : ["  none"]),
    "",
    `In the registry but not found here (${gone.length}):`,
    ...(gone.length ? gone.map((n) => `  ${n.name} (${n.host})`) : ["  none"]),
  ];
  if (missing.length) {
    const fragment: Record<string, { host: string; user: string; keyPath: string }> = {};
    for (const d of missing) {
      const name = d.name.split(".")[0].replace(NODE_NAME_RE, "-").toLowerCase() || "node";
      fragment[name] = { host: d.address ?? d.name, user: "pi", keyPath: "~/.ssh/id_ed25519" };
    }
    lines.push(
      "",
      "HOMELAB_NODES entries for the missing hosts (check user and keyPath before adding; nothing was changed):",
      JSON.stringify(fragment, null, 2),
    );
  }
  return lines.join("\n");
}

/** Split a marked command output into its kind and body. */
function splitMarked(output: string): { kind: "json" | "text" | "message"; body: string } {
  if (output.startsWith(`${JSON_MARK}\n`)) return { kind: "json", body: output.slice(JSON_MARK.length + 1) };
  if (output.startsWith(`${TEXT_MARK}\n`)) return { kind: "text", body: output.slice(TEXT_MARK.length + 1) };
  return { kind: "message", body: output };
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_inventorySync",
    {
      description:
        "Discover nodes from an Ansible inventory or the Tailscale network and compare them with HOMELAB_NODES: " +
        "matched, missing from the registry, and registry nodes not found, plus ready-to-paste entries. Read-only",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        if (args.source === "ansible") {
          const inventoryPath = requiredPathSetting(args.node, "HOMELAB_ANSIBLE_INVENTORY", "/etc/ansible/hosts");
          const q = shellQuote(inventoryPath);
          const cmd =
            `if [ ! -e ${q} ]; then echo ${shellQuote(`Inventory file not found at ${inventoryPath}. Set HOMELAB_ANSIBLE_INVENTORY to the correct path.`)}; ` +
            `elif [ ! -r ${q} ]; then echo ${shellQuote(`Inventory file ${inventoryPath} exists but is not readable by the SSH user.`)} >&2; exit 1; ` +
            `elif command -v ansible-inventory >/dev/null 2>&1 && inv=$(ansible-inventory -i ${q} --list 2>/dev/null); ` +
            `then echo ${JSON_MARK}; printf '%s\\n' "$inv"; ` +
            `else echo ${TEXT_MARK}; cat ${q}; fi`;
          const { kind, body } = splitMarked(await execSSH(cmd, args.node));
          const header = `=== Ansible Inventory (${inventoryPath}) ===`;
          if (kind === "message") return { content: [{ type: "text" as const, text: `${header}\n${body}` }] };
          const found = kind === "json" ? parseAnsibleJson(body) : parseAnsibleIni(body);
          if (kind === "text" && found.length === 0) {
            return {
              content: [{
                type: "text" as const,
                text: `${header}\nNo hosts recognized (only INI inventories are parsed without ansible-inventory).\n\n${body}`,
              }],
            };
          }
          return { content: [{ type: "text" as const, text: `${header}\n${diffInventory(found, listNodes())}` }] };
        }

        // Only a missing binary is reported as "not installed"; a stopped or
        // logged-out daemon keeps its own message (and exit status).
        const cmd =
          "if ! command -v tailscale >/dev/null 2>&1; then echo 'Tailscale is not installed or not in PATH.'; " +
          `else echo ${JSON_MARK}; tailscale status --json 2>&1; fi`;
        const { kind, body } = splitMarked(await execSSH(cmd, args.node));
        const header = "=== Tailscale Peers ===";
        if (kind !== "json") return { content: [{ type: "text" as const, text: `${header}\n${body}` }] };
        let found: Discovered[];
        try {
          found = parseTailscale(body);
        } catch {
          return { content: [{ type: "text" as const, text: `${header}\n${body}` }] };
        }
        const state = (JSON.parse(body) as { BackendState?: string }).BackendState;
        const note = state && state !== "Running" ? `Tailscale state: ${state} (peers may be missing or stale).\n` : "";
        return { content: [{ type: "text" as const, text: `${header}\n${note}${diffInventory(found, listNodes())}` }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
