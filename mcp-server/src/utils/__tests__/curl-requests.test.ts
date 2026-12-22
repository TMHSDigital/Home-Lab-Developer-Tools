import { spawn, spawnSync } from "node:child_process";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adguardAuth, bearerAuth, curlRequest, grafanaAuth, npmGetCommand } from "../service-http.js";
import type { ShellCommand } from "../shell.js";

/** The generated curl calls under a real sh and curl, against a server on this machine. */
const hasCurl = !spawnSync("sh", ["-c", "true"]).error && spawnSync("sh", ["-c", "curl --version"]).status === 0;
// The Windows build of curl cannot open /dev/fd/3; nodes run Linux.
const hasFd = hasCurl && process.platform !== "win32";

interface Seen { method?: string; url?: string; authorization?: string; body: string }

let server: Server;
let port = 0;
const seen: Seen[] = [];
let token = "eyJ.a-b_c.def";

const read = async (req: IncomingMessage) => {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts).toString();
};

beforeAll(async () => {
  server = createServer((req, res) => {
    void read(req).then((body) => {
      seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization, body });
      if (req.url === "/fail") res.statusCode = 401;
      res.end(req.url === "/api/tokens" ? JSON.stringify({ token, expires: "2030-01-01" }) : "reply");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  seen.length = 0;
  token = "eyJ.a-b_c.def";
});
afterEach(() => vi.unstubAllEnvs());

function run(command: ShellCommand): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("sh", ["-c", String(command).replaceAll("//localhost:", "//127.0.0.1:")], { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
    child.stdin.end(command.input?.text ?? "");
  });
}

const AWKWARD = `p'a"s\\s $(printf x) \`y\` #;%41 ü写真\tz`;
const basic = (text: string) => `Basic ${Buffer.from(text).toString("base64")}`;

// Git Bash under load now and then reports a signal for a pipeline that
// finished; Linux, where the nodes run, gets no retry.
const options = { timeout: 30_000, retry: process.platform === "win32" ? 2 : 0 };

describe.skipIf(!hasCurl)("curl requests", options, () => {
  it("logs in with the exact user and password", async () => {
    vi.stubEnv("HOMELAB_ADGUARD_USER", "dns");
    vi.stubEnv("HOMELAB_ADGUARD_PASSWORD", AWKWARD);
    const command = curlRequest({ auth: adguardAuth(), url: `http://localhost:${port}/a?b=1` });
    expect(await run(command)).toMatchObject({ status: 0, stdout: "reply" });
    expect(seen).toEqual([{ method: "GET", url: "/a?b=1", authorization: basic(`dns:${AWKWARD}`), body: "" }]);
  });

  it("prefers a Grafana token and sends it exactly", async () => {
    vi.stubEnv("HOMELAB_GRAFANA_PASSWORD", "unused");
    vi.stubEnv("HOMELAB_GRAFANA_TOKEN", `glsa_x'y"z\\ $(printf x)`);
    await run(curlRequest({ auth: grafanaAuth(), url: `http://localhost:${port}/a` }));
    expect(seen[0].authorization).toBe(`Bearer glsa_x'y"z\\ $(printf x)`);
  });

  it("cannot be given further curl options through a credential", async () => {
    await run(curlRequest({ auth: bearerAuth(`x"\nurl = "http://127.0.0.1:${port}/other`), url: `http://localhost:${port}/a` }));
    expect(seen.map((s) => s.url).filter((u) => u !== "/a")).toEqual([]);
  });

  it("posts a body without credentials exactly", async () => {
    const body = '{"a":"@/etc/hostname\\n\'ü\'"}\nsecond line\n';
    await run(curlRequest({ url: `http://localhost:${port}/a`, post: { body, note: "body" } }));
    expect(seen).toEqual([{ method: "POST", url: "/a", authorization: undefined, body }]);
  });

  it.skipIf(!hasFd)("posts a body together with credentials, whatever its size", async () => {
    for (const body of ["{}", `{"a":"@x ü"}\nsecond line`, "x".repeat(1024 * 1024)]) {
      seen.length = 0;
      const command = curlRequest({
        auth: bearerAuth(AWKWARD.replace("\t", " ")),
        url: `http://localhost:${port}/a`,
        post: { body, note: "body" },
      });
      expect(await run(command)).toMatchObject({ status: 0, stdout: "reply" });
      expect(seen[0].authorization).toBe(Buffer.from(`Bearer ${AWKWARD.replace("\t", " ")}`).toString("latin1"));
      expect(seen[0].body === body).toBe(true);
    }
  });

  it("keeps curl's exit status", async () => {
    expect((await run(curlRequest({ auth: adguardAuth(), url: `http://localhost:${port}/fail` }))).status).toBe(22);
    expect((await run(curlRequest({ url: `http://localhost:${port}/fail`, post: { body: "", note: "" } }))).status).toBe(22);
    if (hasFd) {
      const both = curlRequest({ auth: adguardAuth(), url: `http://localhost:${port}/fail`, post: { body: "{}", note: "" } });
      expect((await run(both)).status).toBe(22);
    }
  });

  it("logs in to Nginx Proxy Manager and uses the token for the request", async () => {
    vi.stubEnv("HOMELAB_NPM_EMAIL", "me@example.com");
    vi.stubEnv("HOMELAB_NPM_PASSWORD", AWKWARD);
    expect(await run(npmGetCommand("/nginx/proxy-hosts", port))).toMatchObject({ status: 0, stdout: "reply" });
    expect(JSON.parse(seen[0].body)).toEqual({ identity: "me@example.com", secret: AWKWARD });
    expect(seen[1]).toMatchObject({ url: "/api/nginx/proxy-hosts", authorization: "Bearer eyJ.a-b_c.def" });
  });

  it.each(["", 'x\\"\nurl = \\"http://127.0.0.1/', "a b"])("treats login token %j as no token", async (value) => {
    token = value;
    const result = await run(npmGetCommand("/x", port));
    expect(result.status).toBe(65);
    expect(result.stderr).toContain("login returned no token");
    expect(seen).toHaveLength(1);
  });
});
