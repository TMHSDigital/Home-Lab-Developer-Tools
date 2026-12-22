import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execSSH, errorResponse } from "../ssh-api.js";
import { sh } from "../shell.js";
import { makeHostKey, startServer, type TestServer } from "./helpers/ssh-server.js";

/** The real ssh2 client against a server on this machine, with known_hosts files made for the test. */
const rsa = makeHostKey("rsa");
const ecdsa = makeHostKey("ecdsa");
const other = makeHostKey("ecdsa");

let dir = "";
let server: TestServer;

beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "homelab host keys ")); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(async () => {
  for (const key of Object.keys(process.env)) if (key.startsWith("HOMELAB_")) vi.stubEnv(key, undefined);
  vi.stubEnv("SSH_AUTH_SOCK", undefined);
  server = await startServer([rsa, ecdsa]);
  vi.stubEnv("HOMELAB_PI_HOST", "127.0.0.1");
  vi.stubEnv("HOMELAB_PI_PORT", String(server.port));
  knownHosts("");
});
afterEach(async () => {
  await server.close();
  vi.unstubAllEnvs();
});

function knownHosts(...lines: string[]): string {
  const file = join(dir, "known_hosts");
  writeFileSync(file, lines.join("\n") + "\n");
  vi.stubEnv("HOMELAB_KNOWN_HOSTS", file);
  return file;
}

const connect = (node?: string) => execSSH(sh`true`, node, { timeoutMs: 5000 });

async function refused(node?: string): Promise<string> {
  const error = await connect(node).then(() => { throw new Error("connected"); }, (e: Error) => e);
  expect(error.name).toBe("SSHHostKeyError");
  // Nothing may reach a server that has not been identified.
  expect(server.commands).toEqual([]);
  expect(server.logins).toBe(0);
  return errorResponse(error).content[0].text;
}

const at = () => `[127.0.0.1]:${server.port}`;
function hashed(name: string): string {
  const salt = randomBytes(20);
  return `|1|${salt.toString("base64")}|${createHmac("sha1", salt).update(name).digest("base64")}`;
}

describe("host key check with known_hosts", { timeout: 15_000 }, () => {
  it("refuses a host that is not known and says how to add it", async () => {
    const text = await refused();
    expect(text).toMatch(/not known/);
    expect(text).toMatch(/SHA256:[A-Za-z0-9+/]{43}/);
    expect(text).toContain(`ssh -p ${server.port} pi@127.0.0.1`);
    expect(text).toContain("HOMELAB_PI_HOST_KEY");
  });

  it("refuses a changed key with its own message", async () => {
    knownHosts(`${at()} ${other.line}`);
    const text = await refused();
    expect(text).toMatch(/has changed/);
    expect(text).toContain("ssh-keygen -R");
    expect(text).toContain(ecdsa.fingerprint);
  });

  it.each([
    ["plain", () => `${at()} ${ecdsa.line}`],
    ["with a comment", () => `${at()} ${ecdsa.line} me@laptop`],
    ["hashed", () => `${hashed(at())} ${ecdsa.line}`],
    ["one of several names", () => `nas.local,${at()},10.0.0.9 ${ecdsa.line}`],
    ["a wildcard", () => `[127.0.0.?]:* ${ecdsa.line}`],
    ["the name without its port", () => `127.0.0.1 ${ecdsa.line}`],
    ["Windows line endings and a byte order mark", () => `\ufeff${at()} ${ecdsa.line}\r`],
  ])("accepts a known key: %s", async (_name, line) => {
    knownHosts("# comment", "", "broken", `x.example ${other.line}`, line());
    await expect(connect()).resolves.toBe("ok");
    expect(server.commands).toEqual(["true"]);
  });

  it("prefers an entry for the port over one for the plain host name", async () => {
    knownHosts(`${at()} ${other.line}`, `127.0.0.1 ${ecdsa.line}`);
    expect(await refused()).toMatch(/has changed/);
    knownHosts(`127.0.0.1 ${other.line}`);
    expect(await refused()).toMatch(/not known/);
  });

  it("asks for the key type it knows when the server has several", async () => {
    for (const key of [rsa, ecdsa]) {
      knownHosts(`${at()} ${key.line}`);
      await expect(connect()).resolves.toBe("ok");
    }
  });

  it("accepts any of several keys listed for the host", async () => {
    knownHosts(`${at()} ${other.line}`, `${at()} ${ecdsa.line}`);
    await expect(connect()).resolves.toBe("ok");
  });

  it("does not accept a key listed for another host, but says so", async () => {
    knownHosts(`nas.local ${ecdsa.line}`);
    const text = await refused();
    expect(text).toMatch(/not known/);
    expect(text).toMatch(/under another name/);
  });

  it("honours exclusions, revoked keys and ignores certificate authorities", async () => {
    knownHosts(`!${at()},[127.*]:* ${ecdsa.line}`);
    expect(await refused()).toMatch(/not known/);
    knownHosts(`${hashed(at())},${at()} ${ecdsa.line}`);
    expect(await refused()).toMatch(/not known/);
    knownHosts(`@cert-authority ${at()} ${ecdsa.line}`);
    expect(await refused()).toMatch(/not known/);
    knownHosts(`${at()} ${ecdsa.line}`, `@revoked * ${ecdsa.line}`);
    expect(await refused()).toMatch(/revoked/);
  });

  it("reports a known_hosts setting that cannot be read", async () => {
    vi.stubEnv("HOMELAB_KNOWN_HOSTS", join(dir, "missing"));
    const error = await connect().catch((e: Error) => e);
    expect((error as Error).message).toMatch(/HOMELAB_KNOWN_HOSTS/);
    expect(server.logins).toBe(0);
  });

  it("does not write to known_hosts", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const file = knownHosts("");
    await refused();
    expect(readFileSync(file, "utf8")).toBe("\n");
    expect(readdirSync(dir)).toEqual(["known_hosts"]);
  });
});

describe("host key check with a pinned key", { timeout: 15_000 }, () => {
  it.each([
    ["a fingerprint", () => ecdsa.fingerprint],
    ["a public key line", () => ecdsa.line],
    ["a public key line of a type the server does not prefer", () => rsa.line],
    ["ssh-keygen -l output", () => `256 ${ecdsa.fingerprint} root@raspberrypi (ECDSA)`],
    ["several fingerprints", () => `${other.fingerprint}, ${ecdsa.fingerprint}`],
  ])("accepts %s", async (_name, pin) => {
    vi.stubEnv("HOMELAB_PI_HOST_KEY", pin());
    await expect(connect()).resolves.toBe("ok");
  });

  it("refuses any other key, even one in known_hosts", async () => {
    knownHosts(`${at()} ${ecdsa.line}`);
    vi.stubEnv("HOMELAB_PI_HOST_KEY", other.fingerprint);
    expect(await refused()).toMatch(/does not match HOMELAB_PI_HOST_KEY/);
  });

  it.each(["yes", " ", ",", "*", "SHA256:short", "MD5:aa:bb", "ssh-ed25519 notbase64!"])("rejects the invalid pin %j", async (pin) => {
    vi.stubEnv("HOMELAB_PI_HOST_KEY", pin);
    const error = await connect().catch((e: Error) => e);
    expect((error as Error).message).toMatch(/HOMELAB_PI_HOST_KEY/);
    expect(server.logins).toBe(0);
  });

  it("checks every node against its own key", async () => {
    vi.stubEnv("HOMELAB_PI_HOST_KEY", other.fingerprint);
    const node = { host: "127.0.0.1", port: server.port };
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({
      good: { ...node, hostKey: ecdsa.fingerprint },
      bad: { ...node, hostKey: other.fingerprint },
      unset: node,
      broken: { ...node, hostKey: 5 },
    }).replace(/,"broken".*\}\}$/, "}"));
    await expect(connect("good")).resolves.toBe("ok");
    server.commands.length = 0;
    server.logins = 0;
    expect(await refused("bad")).toMatch(/"hostKey" of "bad" in HOMELAB_NODES/);
    // The default node's pin does not apply to another node.
    expect(await refused("unset")).toMatch(/not known/);
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ broken: { ...node, hostKey: 5 } }));
    await expect(connect("broken")).rejects.toThrow(/"hostKey"/);
  });
});
