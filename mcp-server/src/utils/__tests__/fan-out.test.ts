import { describe, it, expect, vi, afterEach } from "vitest";
import { forNodes, fanOut } from "../fan-out.js";
import { errorResponse } from "../ssh-api.js";
import { CommandFailedError, DryRunError, SSHConnectionError } from "../errors.js";

const NODES = JSON.stringify({ nas: { host: "nas.test" }, cam: { host: "cam.test" } });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("forNodes against the real node registry", () => {
  it('fails "all" with invalid HOMELAB_NODES without calling read', async () => {
    vi.stubEnv("HOMELAB_NODES", "{bad");
    const read = vi.fn();
    const result = await forNodes("all", read);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HOMELAB_NODES");
    expect(read).not.toHaveBeenCalled();
  });

  it("returns the real errorResponse text for a single failing node", async () => {
    const error = new CommandFailedError("df -h", 1, "df: cannot read table of mounted file systems");
    const result = await forNodes("nas", async () => {
      throw error;
    });
    expect(result).toEqual(errorResponse(error));
    expect(result.isError).toBe(true);
  });

  it('passes the "default" node to read as undefined', async () => {
    vi.stubEnv("HOMELAB_NODES", NODES);
    const read = vi.fn(async (node: string | undefined) => `up ${node ?? "default"}`);
    const result = await forNodes("all", read);
    expect(read).toHaveBeenCalledWith(undefined);
    expect(read).toHaveBeenCalledWith("nas");
    expect(read).toHaveBeenCalledWith("cam");
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toMatch(/^3 of 3 nodes responded\./);
  });

  it("does not count a dry-run node as failed", async () => {
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas.test" } }));
    const result = await forNodes("all", async (node) => {
      if (node === "nas") throw new DryRunError("nas.test", "uptime");
      throw new SSHConnectionError("pi@raspberrypi.local");
    });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toMatch(/^1 of 2 nodes responded\./);
    expect(result.content[0].text).toContain("[dry-run]");
  });

  it("is an error when every node fails", async () => {
    vi.stubEnv("HOMELAB_NODES", NODES);
    const result = await forNodes("all", async () => {
      throw new Error("boom\nsecond line");
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/^0 of 3 nodes responded\./);
    expect(result.content[0].text).toContain("Error: boom");
    expect(result.content[0].text).not.toContain("second line");
  });
});

describe("fanOut against the real node registry", () => {
  it("keeps a failing node's Suggestion line and drops its Command line", async () => {
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas.test" } }));
    const result = await fanOut("all", async (node) =>
      node === "nas"
        ? errorResponse(new SSHConnectionError("pi@nas.test", "nas"))
        : { content: [{ type: "text" as const, text: "ok" }] },
    );
    const text = result.content[0].text;
    expect(result.isError).toBeUndefined();
    expect(text).toMatch(/^1 of 2 nodes responded\./);
    expect(text).toContain("=== nas (nas.test) ===\nError: [SSHConnectionError] Cannot connect to pi@nas.test.");
    expect(text).toContain('Suggestion: Check the host and port in the "nas" entry in HOMELAB_NODES.');
  });

  it("drops the Command line of a failed command", async () => {
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas.test" } }));
    const result = await fanOut("all", async () => errorResponse(new CommandFailedError("long script", 2, "nope")));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error: [CommandFailedError] nope");
    expect(result.content[0].text).not.toContain("Command: long script");
  });
});
