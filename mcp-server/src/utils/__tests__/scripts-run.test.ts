import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { buildComposeCommand, buildStackCommand } from "../compose.js";
import { resticCommand } from "../restic.js";
import { sh, type ShellCommand } from "../shell.js";

/**
 * Run the generated compose and restic scripts under POSIX sh with stub
 * docker, sudo and restic binaries, so quoting and control flow are tested
 * by behavior rather than by substring.
 */
const hasSh = !spawnSync("sh", ["-c", "true"]).error;

/** The path as sh sees it: Git Bash writes C:\\x as /c/x. */
const shPath = (path: string) =>
  path.replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`).replace(/\\/g, "/");

let root = "";
let bin = "";

function stub(name: string, body: string): void {
  const path = join(bin, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

function run(script: ShellCommand): { stdout: string; stderr: string; status: number | null } {
  const r = spawnSync("sh", ["-c", String(script)], {
    encoding: "utf8",
    input: script.input?.text ?? "",
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` },
  });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
}

/** A compose dir whose files list their services as "service <name>" lines. */
function composeDir(files: Record<string, string[]>): string {
  const dir = mkdtempSync(join(root, "compose-"));
  for (const [file, services] of Object.entries(files)) {
    mkdirSync(join(dir, file, ".."), { recursive: true });
    writeFileSync(join(dir, file), services.map((s) => `service ${s}\n`).join(""));
  }
  process.env.HOMELAB_COMPOSE_DIR = shPath(dir);
  return shPath(dir);
}

beforeAll(() => {
  if (!hasSh) return;
  // Windows may give the short form (RUNNER~1), and path settings refuse "~".
  root = mkdtempSync(join(realpathSync.native(tmpdir()), "homelab-scripts-"));
  bin = join(root, "bin");
  mkdirSync(bin);
  stub(
    "docker",
    [
      '[ "$1" = compose ] || exit 2; shift',
      'files=""; while [ "$1" = -f ]; do files="$files $2"; shift 2; done',
      'if [ "$1 $2" = "config --services" ]; then for f in $files; do sed -n "s/^service //p" "$f"; done | sort -u; exit 0; fi',
      'echo "RUN files=$files action=$*"',
    ].join("\n"),
  );
  stub("sudo", 'exec "$@"');
  stub("restic", 'echo "PW=$RESTIC_PASSWORD"; [ -z "$RESTIC_REPOSITORY" ] || echo "REPO=$RESTIC_REPOSITORY"; for a in "$@"; do echo "[$a]"; done');
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

afterEach(() => {
  for (const k of ["HOMELAB_COMPOSE_DIR", "HOMELAB_COMPOSE_FILES", "HOMELAB_BACKUP_REPO", "HOMELAB_RESTIC_ENV_FILE"]) {
    delete process.env[k];
  }
});

describe.skipIf(!hasSh)("buildStackCommand under sh", { timeout: 30_000 }, () => {
  it("acts on the stack's services minus base services, with every file in reference order", () => {
    composeDir({
      "compose.apps.yml": ["vaultwarden", "npm"],
      "compose.monitoring.yml": ["grafana", "prometheus"],
      "compose.base.yml": ["npm", "adguard"],
    });
    const r = run(buildStackCommand([sh`stop $services`], ["compose.apps.yml"]));
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(
      "RUN files= compose.base.yml compose.monitoring.yml compose.apps.yml action=stop vaultwarden",
    );
  });

  it("appends a stack the discovery did not find, once", () => {
    composeDir({ "compose.base.yml": ["npm"], "extra/custom.yml": ["whoami"] });
    const r = run(buildStackCommand([sh`up -d $services`], ["extra/custom.yml", "extra/custom.yml"]));
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("RUN files= compose.base.yml extra/custom.yml action=up -d whoami");
  });

  it("includes base services when compose.base.yml is requested", () => {
    composeDir({ "compose.base.yml": ["npm", "adguard"], "compose.apps.yml": ["vaultwarden"] });
    const r = run(buildStackCommand([sh`restart $services`], ["compose.base.yml"]));
    expect(r.stdout.trim()).toBe("RUN files= compose.base.yml compose.apps.yml action=restart adguard npm");
  });

  it("fails when the stack only holds base services", () => {
    composeDir({ "compose.base.yml": ["npm"], "compose.dup.yml": ["npm"] });
    const r = run(buildStackCommand([sh`stop $services`], ["compose.dup.yml"]));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("No services found in compose.dup.yml.");
    expect(r.stdout).not.toContain("RUN");
  });
});

describe.skipIf(!hasSh)("buildComposeCommand under sh", { timeout: 30_000 }, () => {
  it("fails with a clear message in an empty directory", () => {
    const dir = composeDir({});
    const r = run(buildComposeCommand(sh`ps`));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`No compose files found in ${dir}.`);
  });

  it("keeps a stack file name with spaces and quotes as one argument", () => {
    composeDir({ "compose.my app's.yml": ["web"], "compose.base.yml": ["npm"] });
    expect(run(buildComposeCommand(sh`ps`)).stdout.trim()).toBe(
      "RUN files= compose.base.yml compose.my app's.yml action=ps",
    );
  });

  it("falls back to a single docker-compose.yml", () => {
    composeDir({ "docker-compose.yml": ["app"] });
    expect(run(buildComposeCommand(sh`ps`)).stdout.trim()).toBe("RUN files= docker-compose.yml action=ps");
  });

  it("uses HOMELAB_COMPOSE_FILES in the given order", () => {
    composeDir({ "b.yml": ["b"], "a.yml": ["a"] });
    process.env.HOMELAB_COMPOSE_FILES = "b.yml,a.yml";
    expect(run(buildComposeCommand(sh`pull`)).stdout.trim()).toBe("RUN files= b.yml a.yml action=pull");
  });
});

describe.skipIf(!hasSh)("resticCommand under sh", { timeout: 30_000 }, () => {
  it("sources the env file as root and keeps a quoted repo path as one argument", () => {
    const envFile = join(root, "restic-env");
    writeFileSync(envFile, "RESTIC_PASSWORD=s3cret\n");
    process.env.HOMELAB_RESTIC_ENV_FILE = shPath(envFile);
    process.env.HOMELAB_BACKUP_REPO = "/srv/it's repo";
    const r = run(resticCommand(sh`snapshots --json`));
    expect(r.status).toBe(0);
    expect(r.stdout.trim().split("\n")).toEqual(["PW=s3cret", "[-r]", "[/srv/it's repo]", "[snapshots]", "[--json]"]);
  });

  it("passes a repository URL with a password through the environment, not as an argument", () => {
    const repo = "rest:https://pi:it's%2Fsecret@backup.example/x";
    process.env.HOMELAB_BACKUP_REPO = repo;
    for (const envFile of [shPath(join(root, "absent")), "none"]) {
      process.env.HOMELAB_RESTIC_ENV_FILE = envFile;
      const r = run(resticCommand(sh`snapshots --json`));
      expect(r.stdout.trim().split("\n")).toEqual(["PW=", `REPO=${repo}`, "[snapshots]", "[--json]"]);
    }
  });

  it("runs restic directly when the env file is missing", () => {
    process.env.HOMELAB_RESTIC_ENV_FILE = shPath(join(root, "absent"));
    const r = run(resticCommand(sh`check`));
    const lines = r.stdout.trim().split("\n");
    expect(lines[0]).toBe("PW=");
    expect(lines.at(-1)).toBe("[check]");
  });

  it("refuses a relative env file path", () => {
    process.env.HOMELAB_RESTIC_ENV_FILE = "rel/path";
    expect(() => resticCommand(sh`snapshots`)).toThrow();
  });
});
