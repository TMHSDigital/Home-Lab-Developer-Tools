import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { allContainersCommand } from "../logSearch.js";
import { sh } from "../../utils/shell.js";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe("all-container log search", () => {
  it("limits matches globally and names shortened and omitted containers", () => {
    const dir = mkdtempSync(join(tmpdir(), "log-search-"));
    dirs.push(dir);
    writeFileSync(join(dir, "docker"), `#!/bin/sh
case "$1" in
  ps) printf 'alpha\\nbeta\\ngamma\\n' ;;
  logs) printf 'error one\\nerror two\\nerror three\\n' ;;
esac
`, { mode: 0o755 });
    const cmd = allContainersCommand(sh`pat=error`, "24h", 2);
    const result = spawnSync("sh", ["-c", cmd.toString()], {
      encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH },
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("Shortened containers: alpha");
    expect(result.stdout).toContain("Omitted containers: beta gamma");
    expect(result.stdout.match(/error /g)).toHaveLength(2);
  });
});
