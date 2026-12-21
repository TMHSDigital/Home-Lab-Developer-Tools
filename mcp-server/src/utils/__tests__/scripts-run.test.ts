import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildComposeCommand, buildStackCommand } from "../compose.js";
import { resticCommand } from "../restic.js";

/**
 * Run the generated compose and restic scripts under POSIX sh with stub
 * docker, sudo and restic binaries, so quoting and control flow are tested
 * by behavior rather than by substring.
 */
// Stubs go on PATH with a POSIX separator, so Windows runners skip these.
const hasSh = process.platform !== "win32" && !spawnSync("sh", ["-c", "true"]).error;

let root = "";
let bin = "";

function stub(name: string, body: string): void {
  const path = join(bin, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

function run(script: string): { stdout: string; stderr: string; status: number | null } {
  const r = spawnSync("sh", ["-c", script], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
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
  process.env.HOMELAB_COMPOSE_DIR = dir;
  return dir;
}

beforeAll(() => {
  if (!hasSh) return;
  root = mkdtempSync(join(tmpdir(), "homelab-scripts-"));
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
  stub("restic", 'echo "PW=$RESTIC_PASSWORD"; for a in "$@"; do echo "[$a]"; done');
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

afterEach(() => {
  for (const k of ["HOMELAB_COMPOSE_DIR", "HOMELAB_COMPOSE_FILES", "HOMELAB_BACKUP_REPO", "HOMELAB_RESTIC_ENV_FILE"]) {
    delete process.env[k];
  }
});

describe.skipIf(!hasSh)("buildStackCommand under sh", () => {
  it("acts on the stack's services minus base services, with every file in reference order", () => {
    composeDir({
      "compose.apps.yml": ["vaultwarden", "npm"],
      "compose.monitoring.yml": ["grafana", "prometheus"],
      "compose.base.yml": ["npm", "adguard"],
    });
    const r = run(buildStackCommand(["stop $services"], ["compose.apps.yml"]));
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(
      "RUN files= compose.base.yml compose.monitoring.yml compose.apps.yml action=stop vaultwarden",
    );
  });

  it("appends a stack the discovery did not find, once", () => {
    composeDir({ "compose.base.yml": ["npm"], "extra/custom.yml": ["whoami"] });
    const r = run(buildStackCommand(["up -d $services"], ["extra/custom.yml", "extra/custom.yml"]));
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("RUN files= compose.base.yml extra/custom.yml action=up -d whoami");
  });

  it("includes base services when compose.base.yml is requested", () => {
    composeDir({ "compose.base.yml": ["npm", "adguard"], "compose.apps.yml": ["vaultwarden"] });
    const r = run(buildStackCommand(["restart $services"], ["compose.base.yml"]));
    expect(r.stdout.trim()).toBe("RUN files= compose.base.yml compose.apps.yml action=restart adguard npm");
  });

  it("fails when the stack only holds base services", () => {
    composeDir({ "compose.base.yml": ["npm"], "compose.dup.yml": ["npm"] });
    const r = run(buildStackCommand(["stop $services"], ["compose.dup.yml"]));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("No services found in compose.dup.yml.");
    expect(r.stdout).not.toContain("RUN");
  });
});

describe.skipIf(!hasSh)("buildComposeCommand under sh", () => {
  it("fails with a clear message in an empty directory", () => {
    const dir = composeDir({});
    const r = run(buildComposeCommand("ps"));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`No compose files found in ${dir}.`);
  });

  it("falls back to a single docker-compose.yml", () => {
    composeDir({ "docker-compose.yml": ["app"] });
    expect(run(buildComposeCommand("ps")).stdout.trim()).toBe("RUN files= docker-compose.yml action=ps");
  });

  it("uses HOMELAB_COMPOSE_FILES in the given order", () => {
    composeDir({ "b.yml": ["b"], "a.yml": ["a"] });
    process.env.HOMELAB_COMPOSE_FILES = "b.yml,a.yml";
    expect(run(buildComposeCommand("pull")).stdout.trim()).toBe("RUN files= b.yml a.yml action=pull");
  });
});

describe.skipIf(!hasSh)("resticCommand under sh", () => {
  it("sources the env file as root and keeps a quoted repo path as one argument", () => {
    const envFile = join(root, "restic-env");
    writeFileSync(envFile, "RESTIC_PASSWORD=s3cret\n");
    process.env.HOMELAB_RESTIC_ENV_FILE = envFile;
    process.env.HOMELAB_BACKUP_REPO = "/srv/it's repo";
    const r = run(resticCommand("snapshots --json"));
    expect(r.status).toBe(0);
    expect(r.stdout.trim().split("\n")).toEqual(["PW=s3cret", "[-r]", "[/srv/it's repo]", "[snapshots]", "[--json]"]);
  });

  it("runs restic directly when the env file is missing", () => {
    process.env.HOMELAB_RESTIC_ENV_FILE = join(root, "absent");
    const r = run(resticCommand("check"));
    const lines = r.stdout.trim().split("\n");
    expect(lines[0]).toBe("PW=");
    expect(lines.at(-1)).toBe("[check]");
  });

  it("refuses a relative env file path", () => {
    process.env.HOMELAB_RESTIC_ENV_FILE = "rel/path";
    expect(() => resticCommand("snapshots")).toThrow();
  });
});
