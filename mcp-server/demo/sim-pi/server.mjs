/**
 * A simulated Raspberry Pi for demos and tests: an SSH server on 127.0.0.1
 * that runs the MCP tools' own commands in `sh`, where every system program
 * (docker, restic, systemctl, ...) is a stand-in from ./bin with made-up data.
 *
 * It never reports anything about the computer it runs on: PATH holds only
 * ./bin, and the few absolute paths the tools read are mapped into ./data.
 * It accepts one throwaway key, made for each run, and nothing else.
 */
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ssh2 from "ssh2";

const here = dirname(fileURLToPath(import.meta.url));
const posix = (p) => p.replace(/\\/g, "/");

/** Paths the tools read on a real Pi, and their made-up copies. */
const PATHS = ["/sys/class/thermal/thermal_zone0/temp", "/etc/restic-env", "/opt/backup/backup.sh"];

function findSh() {
  if (process.platform !== "win32") return "/bin/sh";
  const git = [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs")]
    .filter(Boolean)
    .map((base) => join(base, "Git", "usr", "bin", "sh.exe"))
    .find(existsSync);
  if (!git) throw new Error("The simulated Pi needs Git for Windows (for sh.exe).");
  return git;
}

/** Start the simulated Pi. Pass `now` (ms) to stop its clock at that moment. */
export async function startSimPi({ now, port = 0 } = {}) {
  const state = mkdtempSync(join(tmpdir(), "homelab-sim-pi-"));
  const { private: clientKey, public: clientPub } = ssh2.utils.generateKeyPairSync("ed25519");
  const { private: hostKey, public: hostPub } = ssh2.utils.generateKeyPairSync("ed25519");
  const keyPath = join(state, "demo_key");
  writeFileSync(keyPath, clientKey, { mode: 0o600 });
  const allowed = ssh2.utils.parseKey(clientPub).getPublicSSH();
  const sh = findSh();
  const commands = [];

  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on("error", () => {});
    client.on("authentication", (ctx) => {
      const ok =
        ctx.method === "publickey" &&
        ctx.username === "pi" &&
        ctx.key.data.equals(allowed) &&
        (!ctx.signature || ssh2.utils.parseKey(clientPub).verify(ctx.blob, ctx.signature, ctx.hashAlgo) === true);
      return ok ? ctx.accept() : ctx.reject(["publickey"]);
    });
    client.on("ready", () => {
      client.on("session", (accept) => {
        accept().on("exec", (acceptExec, _reject, info) => {
          const stream = acceptExec();
          commands.push(info.command);
          const data = posix(join(here, "data"));
          const command = PATHS.reduce((c, p) => c.replaceAll(p, `${data}/${p.split("/").pop()}`), info.command);
          const child = spawn(sh, ["-c", command], {
            cwd: state,
            windowsHide: true,
            env: {
              PATH: join(here, "bin"),
              SIM_DATA: data,
              SIM_STATE: posix(state),
              SIM_NOW: String(Math.floor((now ?? Date.now()) / 1000)),
              LC_ALL: "C.UTF-8",
              TZ: "UTC",
              ...(process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}),
            },
          });
          child.stdout.on("data", (d) => stream.write(d));
          child.stderr.on("data", (d) => stream.stderr.write(d));
          child.on("error", (e) => { stream.stderr.write(e.message); stream.exit(126); stream.end(); });
          child.on("close", (code) => { stream.exit(code ?? 1); stream.end(); });
        });
      });
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    port: server.address().port,
    keyPath,
    /** What `ssh-keygen -lf` would print on its own screen. */
    fingerprint: `SHA256:${createHash("sha256").update(Buffer.from(hostPub.split(" ")[1], "base64")).digest("base64").replace(/=+$/, "")}`,
    commands,
    async stop() {
      await new Promise((r) => server.close(r));
      rmSync(state, { recursive: true, force: true });
    },
  };
}

// `node demo/sim-pi/server.mjs` keeps one running to try the tools by hand.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pi = await startSimPi();
  console.log(`Simulated Pi on 127.0.0.1 only. Press Ctrl+C to stop.
HOMELAB_PI_HOST=127.0.0.1
HOMELAB_PI_PORT=${pi.port}
HOMELAB_PI_USER=pi
HOMELAB_PI_KEY_PATH=${pi.keyPath}
HOMELAB_PI_HOST_KEY=${pi.fingerprint}`);
  const stop = () => pi.stop().then(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
