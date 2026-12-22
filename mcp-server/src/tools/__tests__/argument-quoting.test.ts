import { describe, it, expect, vi } from "vitest";
import { z } from "zod";

vi.mock("../../utils/ssh-api.js", async (importOriginal) => {
  const { mockSSHModule } = await import("./helpers/mock-ssh.js");
  return mockSSHModule(await importOriginal<typeof import("../../utils/ssh-api.js")>());
});
import { useSSHMock } from "./helpers/mock-ssh.js";
import { execSSH } from "../../utils/ssh-api.js";
import { TOOLS } from "../../tool-registry.js";
import { capture } from "./helpers/capture.js";
import { MINIMAL_ARGS } from "./helpers/minimal-args.js";
import { hasShell, runInSandbox, SPECIAL_TEXT } from "./helpers/shell-sandbox.js";

const mockExecSSH = vi.mocked(execSSH);
useSSHMock(mockExecSSH, { nas: { host: "nas.local" } });

/** Replies that let multi-step tools reach their later commands, with special text in every field they reuse. */
function reply(command: string, text: string): string {
  if (command.includes("/control/filtering/status")) {
    return JSON.stringify({ filters: [{ url: "https://l.example/a.txt", name: text, enabled: true, extra: text }] });
  }
  if (command.includes("command -v")) return "installed";
  return text;
}

interface Planned { label: string; text: string; input?: string }

/** Every command a tool sends when called with these arguments, skipping schema validation. */
async function plan(tool: string, args: Record<string, unknown>, text: string, label: string): Promise<Planned[]> {
  const { handler } = capture(TOOLS[tool] as (server: never) => void);
  const sent: Planned[] = [];
  mockExecSSH.mockImplementation(async (command) => {
    sent.push({ label, text: String(command) });
    return reply(String(command), text);
  });
  // Rejecting the value is as good as quoting it.
  await handler(args).catch(() => undefined);
  return sent;
}

function baseType(schema: z.ZodType): z.ZodType {
  let s = schema as z.ZodType & { unwrap?: () => z.ZodType };
  while (s instanceof z.ZodOptional || s instanceof z.ZodDefault || s instanceof z.ZodNullable) s = s.unwrap() as typeof s;
  return s;
}

/** Values of a field with `text` in every string position; none for numbers, booleans and enums. */
function variants(schema: z.ZodType, text: string): unknown[] {
  const s = baseType(schema);
  if (s instanceof z.ZodString) return [text];
  if (s instanceof z.ZodArray) return variants(s.element as z.ZodType, text).map((v) => [v]);
  if (s instanceof z.ZodObject) {
    return Object.entries(s.shape).flatMap(([key, field]) =>
      variants(field as z.ZodType, text).map((v) => ({ name: "n", value: "v", [key]: v })));
  }
  if (s instanceof z.ZodUnion) return s.options.flatMap((o) => variants(o as z.ZodType, text));
  if (s instanceof z.ZodRecord) return [{ [text]: "v" }, ...variants(s.valueType as z.ZodType, text).map((v) => ({ k: v }))];
  if (s instanceof z.ZodNumber || s instanceof z.ZodBoolean || s instanceof z.ZodEnum || s instanceof z.ZodLiteral) return [];
  // A silent [] would leave a new kind of field untested.
  throw new Error(`Teach variants() about ${s.constructor.name}.`);
}

async function expectInert(all: Planned[]): Promise<void> {
  // A command without the text cannot run it; run each distinct one that has it.
  const byText = new Map(all.filter((p) => p.text.includes("MARK")).map((p) => [p.text, p]));
  const planned = [...byText.values()];
  const runs = await runInSandbox(planned);
  const executed = planned.filter((_, i) => runs[i].executed).map((p) => p.label);
  expect([...new Set(executed)]).toEqual([]);
}

/** Every HOMELAB_* setting that ends up in a command. */
const SETTINGS = [
  "HOMELAB_COMPOSE_DIR", "HOMELAB_COMPOSE_FILES", "HOMELAB_BACKUP_REPO", "HOMELAB_BACKUP_SCRIPT", "HOMELAB_RESTIC_ENV_FILE",
  "HOMELAB_RESTIC_PASSWORD_FILE", "HOMELAB_ANSIBLE_INVENTORY", "HOMELAB_ADGUARD_PORT", "HOMELAB_ADGUARD_USER",
  "HOMELAB_ADGUARD_PASSWORD", "HOMELAB_GRAFANA_TOKEN", "HOMELAB_GRAFANA_USER", "HOMELAB_GRAFANA_PASSWORD",
  "HOMELAB_NPM_EMAIL", "HOMELAB_NPM_PASSWORD", "HOMELAB_NTFY_TOPICS", "HOMELAB_UPTIME_KUMA_SLUG", "HOMELAB_SPEEDTEST_TOKEN",
];

describe.skipIf(!hasShell)("arguments reach the node as data", { timeout: 60_000 }, () => {
  it.each(SPECIAL_TEXT.map((t) => [t]))("no tool argument is run by the shell: %j", async (text) => {
    const planned: Planned[] = [];
    for (const tool of Object.keys(TOOLS)) {
      const { shape } = capture(TOOLS[tool] as (server: never) => void);
      const base = z.object(shape).parse(MINIMAL_ARGS[tool] ?? {}) as Record<string, unknown>;
      planned.push(...(await plan(tool, base, text, `${tool} (reply)`)));
      for (const [field, schema] of Object.entries(shape)) {
        // nodeExec runs the caller's command on purpose, behind confirm.
        if (field === "node" || (tool === "nodeExec" && field === "command")) continue;
        for (const value of variants(schema as z.ZodType, text)) {
          planned.push(...(await plan(tool, { ...base, [field]: value }, text, `${tool}.${field}`)));
        }
      }
      if (tool === "inventorySync") planned.push(...(await plan(tool, { source: "ansible" }, text, `${tool} (reply)`)));
    }
    expect(planned.length).toBeGreaterThan(100);
    await expectInert(planned);
  });

  it.each([[SPECIAL_TEXT[1]], [SPECIAL_TEXT[3]], [SPECIAL_TEXT[6]]])("no setting is run by the shell: %j", async (text) => {
    const planned: Planned[] = [];
    for (const key of SETTINGS) {
      vi.stubEnv(key, text);
      for (const tool of Object.keys(TOOLS)) {
        if (tool === "nodeExec") continue;
        const { shape } = capture(TOOLS[tool] as (server: never) => void);
        planned.push(...(await plan(tool, z.object(shape).parse(MINIMAL_ARGS[tool] ?? {}), "ok", `${tool} with ${key}`)));
      }
      vi.unstubAllEnvs();
    }
    await expectInert(planned);
  });

  it("delivers unusual but valid names, quotes and other languages as one exact argument", async () => {
    const NAME = `/srv/Oma's "Bilder" 写真/été & $HOME *`;
    const cases: Array<[tool: string, args: Record<string, unknown>, argument: string]> = [
      ["diskUsage", { path: NAME }, NAME],
      ["backupRestore", { snapshot: "latest", target: NAME, include: NAME, confirm: true }, `--include=${NAME}`],
      ["backupList", { path: NAME, tag: NAME }, NAME],
      ["backupForget", { keepLast: 1, tag: NAME, dryRun: true, confirm: false }, NAME],
      ["certRenew", { domain: "münchen.example", confirm: true }, "--cert-name=münchen.example"],
      ["fail2banStatus", { jail: "nginx http-auth" }, "nginx http-auth"],
      ["journalLogs", { unit: "getty@tty1.service" }, "--unit=getty@tty1.service"],
      ["journalLogs", { unit: "dev-disk\\x2dlabel.device" }, "--unit=dev-disk\\x2dlabel.device"],
      ["serviceLogs", { service: "my_app.v2-1" }, "my_app.v2-1"],
      ["backupDiff", { snapshotA: "abc123:/srv/it's here", snapshotB: "latest" }, "abc123:/srv/it's here"],
    ];
    const planned: Planned[] = [];
    for (const [tool, args] of cases) {
      const { shape } = capture(TOOLS[tool] as (server: never) => void);
      const sent = await plan(tool, z.object(shape).parse(args), "installed", tool);
      planned.push(sent[sent.length - 1]);
    }
    const runs = await runInSandbox(planned);
    cases.forEach(([tool, , argument], i) => {
      expect(runs[i].calls, tool).toContain(`[${argument}]\n`);
    });
  });

  /** Commands for every string field set to `text`, where the tool's own schema accepts it. */
  async function planAccepted(text: string): Promise<Planned[]> {
    const planned: Planned[] = [];
    for (const tool of Object.keys(TOOLS)) {
      const { shape } = capture(TOOLS[tool] as (server: never) => void);
      for (const [field, schema] of Object.entries(shape)) {
        if (field === "node" || (tool === "nodeExec" && field === "command")) continue;
        for (const value of variants(schema as z.ZodType, text)) {
          const args = z.object(shape).safeParse({ ...MINIMAL_ARGS[tool], [field]: value });
          if (args.success) planned.push(...(await plan(tool, args.data, "installed", `${tool}.${field}`)));
        }
      }
    }
    return planned;
  }

  it("never passes a value where a program would read it as an option", async () => {
    const planned = (await planAccepted("--zz-option")).filter((p) => p.text.includes("--zz-option"));
    expect(planned.length).toBeGreaterThan(5);
    const runs = await runInSandbox(planned);
    const wrong = planned.filter((_, i) => {
      const calls = runs[i].calls.split("\n");
      return calls.some((call, at) => {
        const program = /^(\S+)\[--zz-option\]$/.exec(call)?.[1];
        if (!program) return false;
        // Fine after "--", or as the value of the option before it.
        let first = at;
        while (first > 0 && calls[first - 1].startsWith(`${program}[`)) first--;
        return !calls.slice(first, at).includes(`${program}[--]`) && !calls[at - 1].startsWith(`${program}[-`);
      });
    });
    expect([...new Set(wrong.map((p) => `${p.label}: ${p.text}`))]).toEqual([]);
  });

  it("never lets a value change the path of a request", async () => {
    for (const text of ["../zz", "zz/../../yy", "zz?a=b", "zz#x"]) {
      const wrong = (await planAccepted(text)).filter((p) => new RegExp(`https?://[^' ]*/${text.replace(/[.?]/g, "\\$&")}`).test(p.text));
      expect(wrong.map((p) => `${p.label}: ${p.text}`)).toEqual([]);
    }
  });

  it.each([
    ["serviceLogs", { service: "--help" }],
    ["serviceLogs", { service: "a b" }],
    ["serviceRestart", { service: "../x", confirm: true }],
    ["journalLogs", { unit: "a b" }],
    ["backupDiff", { snapshotA: "--json", snapshotB: "latest" }],
    ["backupRestore", { snapshot: "-latest", target: "/tmp/x", confirm: true }],
    ["fail2banStatus", { jail: "-x" }],
    ["certRenew", { domain: "../example.org", confirm: true }],
    ["diskUsage", { path: "srv" }],
    ["diskUsage", { path: "/srv\n/etc" }],
  ])("%s refuses %j before anything is sent", (tool, args) => {
    const { shape } = capture(TOOLS[tool] as (server: never) => void);
    expect(z.object(shape).safeParse(args).success).toBe(false);
  });

  it.each([["serviceHealth", "service"], ["logSearch", "service"], ["backupList", "tag"], ["journalLogs", "unit"], ["certRenew", "domain"]])(
    "%s treats an empty %s as not given",
    (tool, field) => {
      const { shape } = capture(TOOLS[tool] as (server: never) => void);
      expect(z.object(shape).safeParse({ ...MINIMAL_ARGS[tool], [field]: "" }).success).toBe(true);
    },
  );
});
