import { describe, it, expect, vi } from "vitest";
import { z } from "zod";

vi.mock("../../utils/ssh-api.js", async (importOriginal) => {
  const { mockSSHModule } = await import("./helpers/mock-ssh.js");
  return mockSSHModule(await importOriginal<typeof import("../../utils/ssh-api.js")>());
});
import { useSSHMock } from "./helpers/mock-ssh.js";
import { execSSH } from "../../utils/ssh-api.js";
import { CommandFailedError, DryRunError } from "../../utils/errors.js";
import { TOOLS } from "../../tool-registry.js";
import { capture } from "./helpers/capture.js";
import { MINIMAL_ARGS } from "./helpers/minimal-args.js";

const mockExecSSH = vi.mocked(execSSH);
useSSHMock(mockExecSSH);

/** Awkward on purpose: quotes, spaces, a slash and other scripts all change shape when encoded. */
const VALUES: Record<string, string> = {
  HOMELAB_ADGUARD_PASSWORD: `ad'g "uard/ü secret1`,
  HOMELAB_GRAFANA_TOKEN: "glsa_grafana'token\\x2",
  HOMELAB_NPM_PASSWORD: `npm"pass/word 写真3`,
  HOMELAB_SPEEDTEST_TOKEN: "7|speedtest-token+4",
};
const REPO_PASSWORD = "repo-pass%2Fword5";

function setUp(): void {
  for (const [key, value] of Object.entries(VALUES)) vi.stubEnv(key, value);
  vi.stubEnv("HOMELAB_BACKUP_REPO", `rest:https://backup:${REPO_PASSWORD}@backup.example/pi`);
}

const quoted = (v: string) => v.replace(/'/g, "'\\''");
const json = (v: string) => JSON.stringify(v).slice(1, -1);

/** The forms a value takes in commands, JSON, URLs and headers. */
function forms(value: string): string[] {
  return [
    value, json(value), quoted(value), quoted(json(value)), json(value).replaceAll("/", "\\/"),
    encodeURIComponent(value), encodeURIComponent(value).replaceAll("%20", "+"),
    encodeURIComponent(value).replace(/%../g, (m) => m.toLowerCase()),
    Buffer.from(value).toString("hex"),
  ];
}

/** Base64 of the value after 0, 1 or 2 other bytes, as in basic auth, in both alphabets. */
function base64Forms(value: string): string[] {
  const all = ["", "u", "u:"].map((before) => Buffer.from(before + value).toString("base64"));
  return [...all, ...all.map((b) => b.replaceAll("+", "-").replaceAll("/", "_"))];
}

function expectNoCredentials(text: string, label: string): void {
  for (const value of [...Object.values(VALUES), REPO_PASSWORD]) {
    // The first and last few base64 characters also depend on the neighbouring text.
    for (const form of [...forms(value), ...base64Forms(value).map((b) => b.slice(4, -4))]) expect(text.includes(form), `${label} shows ${form}`).toBe(false);
  }
}

async function run(tool: string, reply: (command: string) => Promise<string>, confirm = true): Promise<string> {
  const { shape, handler } = capture(TOOLS[tool] as (server: never) => void);
  const args = z.object(shape).parse({ ...MINIMAL_ARGS[tool], ...("confirm" in shape ? { confirm } : {}) });
  mockExecSSH.mockImplementation(async (command) => reply(String(command)));
  const result = await handler(args);
  return result.content.map((c) => c.text).join("\n");
}

const tools = Object.keys(TOOLS).sort();

describe("credentials", () => {
  it.each(tools)("%s keeps them off the command line", async (tool) => {
    setUp();
    await run(tool, async (command) =>
      command.includes("filtering/status")
        ? JSON.stringify({ filters: [{ url: "https://l.example/a.txt", name: "a", enabled: true }] })
        : "installed");
    for (const [command] of mockExecSSH.mock.calls) expectNoCredentials(String(command), "the command");
  });

  it.each(tools)("%s keeps them out of errors, dry runs and previews", async (tool) => {
    setUp();
    const echo = [...Object.values(VALUES), REPO_PASSWORD].flatMap((v) => [...forms(v), ...base64Forms(v)]).join("\n");
    expectNoCredentials(await run(tool, async (command) => { throw new CommandFailedError(command, 1, echo); }), "an error");
    expectNoCredentials(await run(tool, async () => { throw new Error(echo); }), "a plain error");
    expectNoCredentials(await run(tool, async (command) => { throw new DryRunError("pi.local", command); }), "a dry run");
    expectNoCredentials(await run(tool, async () => echo), "output");
    if (tool !== "nodeExec") expectNoCredentials(await run(tool, async () => echo, false), "a preview");
  });
});
