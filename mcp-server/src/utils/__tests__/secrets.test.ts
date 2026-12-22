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

  it("hides a token whose setting ends in a line break", () => {
    vi.stubEnv("HOMELAB_GRAFANA_TOKEN", "glsa_FAKEtoken123\n");
    expect(redact("token glsa_FAKEtoken123 refused")).toBe("token **** refused");
  });

  it.each([
    ["fake&pass<99>", ["fake\\u0026pass\\u003c99\\u003e", "fake\\u0026pass\\u003C99\\u003E", "fake&amp;pass&lt;99&gt;"]],
    ["Fäké-pass-99", ["F\\u00e4k\\u00e9-pass-99", "F\\u00E4k\\u00E9-pass-99", "F%C3%A4k%C3%A9-pass-99"]],
    ['fa"ke\\pass99', ['fa\\"ke\\\\pass99', JSON.stringify(JSON.stringify('fa"ke\\pass99')).slice(3, -3), "fa&#34;ke\\pass99", "fa&quot;ke\\pass99"]],
  ])("hides %s as JSON, nested JSON, HTML and URL text", (secret, forms) => {
    vi.stubEnv("HOMELAB_ADGUARD_PASSWORD", secret);
    for (const form of [secret, ...forms]) expect(redact(`[${form}]`)).toBe("[****]");
  });

  it("hides the basic auth text of a short password", () => {
    vi.stubEnv("HOMELAB_ADGUARD_PASSWORD", "fk7Qz");
    expect(redact(`Basic ${Buffer.from("admin:fk7Qz").toString("base64")}`)).toBe("Basic ****");
  });

  it("leaves data around a URL as it is", () => {
    for (const text of [
      '[{"forward":"http://nas:8080","owner":{"email":"me@example.com"},"enabled":0}]',
      '{"url":"http://nas:3000","title":"a@b"}',
      "http://nas:8080, me@example.com",
      "http://nas:8080?mail=me@example.com",
      "echo http://a:$(date)@b",
      "Authorization: Bearer $(date)",
    ]) expect(redact(text)).toBe(text);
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
    expect(urlPassword("rest:https://u:a/b c@h/")).toBe("a/b c");
    expect(urlPassword("sftp:user@host:/srv/repo")).toBeUndefined();
    expect(urlPassword("/mnt/backup/restic")).toBeUndefined();
  });
});
