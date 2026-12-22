import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Runs generated commands under a real POSIX sh with no PATH: every program
 * the tools use is a shell function that records its arguments, so nothing
 * on the machine or the network is touched. Works with Git's sh on Windows.
 */
export const hasShell = !spawnSync("sh", ["-c", "true"]).error;

/** Characters that are special to a shell, and a command that leaves a file named MARK if it is ever run. */
export const SPECIAL_TEXT = [
  "a;: >MARK;b",
  "a';: >MARK;'b",
  'a";: >MARK;"b',
  "$(: >MARK)",
  "`: >MARK`",
  "a\n: >MARK\nb",
  "a\\';: >MARK;'b\\",
  "a&&: >MARK||: >MARK",
  "a|: >MARK",
  "--opt=$(: >MARK)",
];

const PROGRAMS = [
  "docker", "sudo", "curl", "restic", "journalctl", "systemctl", "openssl", "certbot", "trivy", "tailscale",
  "du", "df", "sort", "head", "tail", "grep", "sed", "awk", "cat", "ls", "tac", "xargs", "zgrep", "mktemp", "nproc",
  "base64", "uniq", "tr", "ip", "free", "uptime", "uname", "hostname", "lsmod", "apt", "python3", "ansible-inventory", "rm", "sleep",
];

/** Programs that run a command from their arguments do so here too, with the same stand-ins. */
const NESTED = `
record() { p=$1; shift; for a in "$@"; do printf '%s[%s]\\n' "$p" "$a" >&9; done; }
nested() { while :; do case "$1" in -*) shift;; *) break;; esac; done; case "$1" in "" | */* | *" "*) return 0;; esac; "$@"; }
sudo() { record sudo "$@"; nested "$@"; return 0; }
sh() { record sh "$@"; [ "$1" = -c ] || return 0; c=$2; shift 2; [ $# -eq 0 ] || shift; ( eval "$c" ); return 0; }
bash() { sh "$@"; }
docker() { record docker "$@"; [ "$1" = volume ] && echo /data; [ "$1" = exec ] && { shift; while :; do case "$1" in -*) shift;; *) break;; esac; done; shift; nested "$@"; }; return 0; }
`;

export interface SandboxRun {
  /** True when text from an argument was run as a command. */
  executed: boolean;
  /** One line per recorded argument, as "<program>[<arg>]". */
  calls: string;
}

interface Script { text: string; input?: string }

/** Run each script in its own directory and subshell, spread over a few sh processes. */
export async function runInSandbox(scripts: Script[]): Promise<SandboxRun[]> {
  const size = Math.max(1, Math.ceil(scripts.length / 4));
  const chunks: Script[][] = [];
  for (let i = 0; i < scripts.length; i += size) chunks.push(scripts.slice(i, i + size));
  return (await Promise.all(chunks.map(runChunk))).flat();
}

async function runChunk(scripts: Script[]): Promise<SandboxRun[]> {
  const root = mkdtempSync(join(tmpdir(), "homelab-sandbox-"));
  try {
    const stubs = PROGRAMS.filter((p) => !p.includes("-"))
      // `volume inspect` must print a path so the rest of the script runs.
      .map((p) => `${p}() { for a in "$@"; do printf '%s[%s]\\n' ${p} "$a" >&9; done; [ "$1" = volume ] && echo /data; return 0; }`)
      .join("\n") + NESTED;
    writeFileSync(join(root, "stubs.sh"), `${stubs}\n`);
    scripts.forEach((s, i) => {
      mkdirSync(join(root, String(i)));
      writeFileSync(join(root, String(i), "cmd.sh"), s.text);
      writeFileSync(join(root, String(i), "in"), s.input ?? "");
    });
    const driver =
      `PATH=/nonexistent; . ./stubs.sh; i=0; ` +
      `while [ $i -lt ${scripts.length} ]; do ( cd "$i" && . ./cmd.sh ) <"$i/in" >"$i/out" 2>"$i/err" 9>"$i/calls"; i=$((i+1)); done`;
    await new Promise<void>((resolve, reject) => {
      const child = spawn("sh", ["-c", driver], { cwd: root, stdio: "ignore", timeout: 60_000, windowsHide: true });
      child.on("error", reject);
      // A stopped driver has not run everything, so its result means nothing.
      child.on("close", (code) => (code === null ? reject(new Error("sandbox timed out")) : resolve()));
    });
    return scripts.map((_, i) => ({
      executed: existsSync(join(root, String(i), "MARK")),
      calls: readFileSync(join(root, String(i), "calls"), "utf8"),
    }));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
