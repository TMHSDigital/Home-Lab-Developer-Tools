import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { buildComposeCommand, SERVICE_NAME_RE } from "../utils/compose.js";
import { completeJson } from "../utils/json-output.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sh } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  services: z
    .array(z.string().regex(SERVICE_NAME_RE, "Use a compose service name (letters, digits, '.', '_', '-')"))
    .min(1)
    .optional()
    .describe("Only report these services (default: all)"),
  findings: z
    .boolean()
    .optional()
    .default(true)
    .describe(
      "Also list problems the compose rules flag: no memory limit, no healthcheck, privileged or added capabilities, " +
        "host networking, ports published on all interfaces, untagged or :latest images, weak-looking credentials",
    ),
};

const portSchema = z
  .object({
    target: z.number().optional(),
    published: z.union([z.string(), z.number()]).optional(),
    host_ip: z.string().optional(),
    protocol: z.string().optional(),
  })
  .passthrough();

const serviceSchema = z
  .object({
    image: z.string().optional(),
    ports: z.array(portSchema).optional(),
    volumes: z
      .array(z.object({ type: z.string().optional(), source: z.string().optional(), target: z.string().optional() }).passthrough())
      .optional(),
    privileged: z.boolean().optional(),
    cap_add: z.array(z.string()).optional(),
    network_mode: z.string().optional(),
    restart: z.string().optional(),
    healthcheck: z.object({ disable: z.boolean().optional(), test: z.unknown().optional() }).passthrough().optional(),
    mem_limit: z.union([z.string(), z.number()]).optional(),
    cpus: z.union([z.string(), z.number()]).optional(),
    deploy: z
      .object({
        resources: z
          .object({ limits: z.object({ memory: z.union([z.string(), z.number()]).optional(), cpus: z.union([z.string(), z.number()]).optional() }).passthrough().optional() })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .nullish(),
    logging: z.object({ driver: z.string().optional(), options: z.record(z.string(), z.unknown()).nullish() }).passthrough().optional(),
    environment: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).nullish(),
  })
  .passthrough();

const configSchema = z.object({ services: z.record(z.string(), serviceSchema).optional() }).passthrough();

type Service = z.infer<typeof serviceSchema>;

const SECRET_KEY_RE = /(PASS(WORD)?|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY)(_FILE)?$/i;
const WEAK_VALUES = new Set(["admin", "password", "changeme", "123456", "secret", "test", "root", "default", "example", "postgres", "mysql", "mongo"]);

/** True when a credential value looks like an installer default or is short. */
function weakCredential(key: string, value: unknown): boolean {
  if (/_FILE$/i.test(key) || typeof value !== "string" || value === "") return false;
  return WEAK_VALUES.has(value.toLowerCase()) || value.length < 12;
}

const memoryLimit = (s: Service) => s.deploy?.resources?.limits?.memory ?? s.mem_limit;
const cpuLimit = (s: Service) => s.deploy?.resources?.limits?.cpus ?? s.cpus;

function describePort(p: z.infer<typeof portSchema>): string {
  const host = p.host_ip ? `${p.host_ip}:` : "";
  const proto = p.protocol && p.protocol !== "tcp" ? `/${p.protocol}` : "";
  return p.published !== undefined && p.published !== "" ? `${host}${p.published}->${p.target}${proto}` : `${p.target}${proto} (not published)`;
}

/** Problems the compose rules would flag for one service. Never includes credential values. */
export function serviceFindings(s: Service): string[] {
  const out: string[] = [];
  if (memoryLimit(s) === undefined) out.push("no memory limit (resource-limits)");
  if (!s.healthcheck || s.healthcheck.disable) out.push("no healthcheck");
  if (s.privileged) out.push("runs privileged (privileged-containers)");
  if (s.cap_add?.length) out.push(`adds capabilities ${s.cap_add.join(", ")} (privileged-containers)`);
  if (s.network_mode === "host") out.push("uses host networking (privileged-containers)");
  const open = (s.ports ?? []).filter((p) => p.published !== undefined && p.published !== "" && (!p.host_ip || p.host_ip === "0.0.0.0" || p.host_ip === "::"));
  if (open.length) out.push(`publishes ${open.map(describePort).join(", ")} on all interfaces (exposed-ports)`);
  const lastPart = s.image?.split("/").pop() ?? "";
  if (s.image && !s.image.includes("@sha256:") && (!lastPart.includes(":") || lastPart.endsWith(":latest"))) {
    out.push(`image ${s.image} is untagged or :latest`);
  }
  for (const [key, value] of Object.entries(s.environment ?? {})) {
    if (SECRET_KEY_RE.test(key) && weakCredential(key, value)) out.push(`${key} looks weak or default (weak-credentials)`);
  }
  return out;
}

/** One line block per service; environment shows keys only. */
export function formatConfig(json: string, only?: string[], findings = true): string {
  const config = configSchema.parse(JSON.parse(json));
  const all = config.services ?? {};
  const names = Object.keys(all).sort();
  const missing = (only ?? []).filter((n) => !(n in all));
  if (missing.length) {
    throw new Error(`Unknown service: ${missing.join(", ")}. Known services: ${names.join(", ")}`);
  }
  const blocks: string[] = [];
  let flagged = 0;
  for (const name of only ? [...new Set(only)] : names) {
    const s = all[name];
    const lines = [`${name}`, `  image: ${s.image ?? "(build)"}`];
    if (s.restart) lines.push(`  restart: ${s.restart}`);
    if (s.ports?.length) lines.push(`  ports: ${s.ports.map(describePort).join(", ")}`);
    if (s.volumes?.length) lines.push(`  volumes: ${s.volumes.map((v) => `${v.source ?? "(anonymous)"}:${v.target}`).join(", ")}`);
    if (s.network_mode) lines.push(`  network_mode: ${s.network_mode}`);
    if (s.privileged) lines.push("  privileged: true");
    if (s.cap_add?.length) lines.push(`  cap_add: ${s.cap_add.join(", ")}`);
    lines.push(`  healthcheck: ${s.healthcheck && !s.healthcheck.disable ? "yes" : "no"}`);
    lines.push(`  limits: memory ${memoryLimit(s) ?? "none"}, cpus ${cpuLimit(s) ?? "none"}`);
    if (s.logging?.driver || s.logging?.options) {
      const opts = Object.entries(s.logging.options ?? {}).map(([k, v]) => `${k}=${String(v)}`).join(", ");
      lines.push(`  logging: ${s.logging.driver ?? "default"}${opts ? ` (${opts})` : ""}`);
    }
    const envKeys = Object.keys(s.environment ?? {}).sort();
    if (envKeys.length) lines.push(`  environment keys (values hidden): ${envKeys.join(", ")}`);
    if (findings) {
      const f = serviceFindings(s);
      if (f.length) flagged++;
      for (const item of f) lines.push(`  ! ${item}`);
    }
    blocks.push(lines.join("\n"));
  }
  const header = findings
    ? `${blocks.length} service(s); ${flagged} with findings.`
    : `${blocks.length} service(s).`;
  return [header, ...blocks].join("\n\n");
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_composeConfig",
    {
      description:
        "Audit the compose config deployed on the node (docker compose config): per service image, ports, volumes, " +
        "privileges, restart policy, healthcheck, limits, logging and environment keys (values hidden), plus rule findings. " +
        "A config error returns compose's message, so it doubles as a check before homelab_composeUp",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const output = await execSSH(buildComposeCommand(sh`config --format json`, args.node), args.node);
        return {
          content: [{ type: "text" as const, text: formatConfig(completeJson(output), args.services, args.findings ?? true) }],
        };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
