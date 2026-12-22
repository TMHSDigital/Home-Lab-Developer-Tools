import { afterEach, describe, expect, it, vi } from "vitest";
import { redact, urlPassword } from "../secrets.js";

afterEach(() => vi.unstubAllEnvs());

describe("redact", () => {
  it("hides a node's own credentials", () => {
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas", env: { HOMELAB_NPM_PASSWORD: "nas-secret" } }, x: null }));
    expect(redact("a nas-secret b")).toBe("a **** b");
  });

  it("hides basic auth in base64 wherever the password falls in it", () => {
    vi.stubEnv("HOMELAB_ADGUARD_PASSWORD", "correct horse battery");
    for (const user of ["a", "ab", "abc", "admin"]) {
      const encoded = Buffer.from(`${user}:correct horse battery`).toString("base64");
      expect(redact(encoded)).toMatch(/^.{0,8}\*{4}.{0,4}$/);
    }
  });

  it("hides short values only as whole words and leaves public defaults alone", () => {
    vi.stubEnv("HOMELAB_NPM_PASSWORD", "cat");
    vi.stubEnv("HOMELAB_ADGUARD_PASSWORD", "admin");
    vi.stubEnv("HOMELAB_GRAFANA_PASSWORD", "ab");
    expect(redact("cat concatenate admin ab")).toBe("**** concatenate admin ab");
  });

  it("hides passwords in URLs and bearer tokens it was not told about", () => {
    expect(redact("rest:https://me:s3cr@et%2F@host/x")).toBe("rest:https://me:****@host/x");
    expect(redact("Authorization: Bearer abc.def'")).toBe("Authorization: Bearer ****'");
    expect(redact("http://localhost:3000/a@b http://[::1]:80/ user@host:/path")).toBe("http://localhost:3000/a@b http://[::1]:80/ user@host:/path");
  });

  it("does not treat paths to credential files as credentials", () => {
    vi.stubEnv("HOMELAB_RESTIC_PASSWORD_FILE", "/root/.restic-pass");
    expect(redact("cat /root/.restic-pass")).toBe("cat /root/.restic-pass");
  });

  it("copes with regex characters and a broken node list", () => {
    vi.stubEnv("HOMELAB_NODES", "{oops");
    vi.stubEnv("HOMELAB_NPM_PASSWORD", "a.*+?^${}()|[]\\-/z");
    expect(redact("x a.*+?^${}()|[]\\-/z y")).toBe("x **** y");
    expect(redact("nothing here")).toBe("nothing here");
  });

  it("finds the password in repository URLs", () => {
    expect(urlPassword("rest:https://u:p@h/")).toBe("p");
    expect(urlPassword("sftp:user@host:/srv/repo")).toBeUndefined();
    expect(urlPassword("/mnt/backup/restic")).toBeUndefined();
  });
});
