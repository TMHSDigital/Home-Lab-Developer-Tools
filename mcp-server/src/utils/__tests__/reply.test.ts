import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maxReadBytes, TailBuffer, withOutputBudget } from "../output.js";
import { forNodes } from "../fan-out.js";
import { limitReply } from "../reply.js";

const SECRET = "made-up-password-7731";

describe("limitReply", () => {
  beforeEach(() => {
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "");
    vi.stubEnv("HOMELAB_GRAFANA_PASSWORD", SECRET);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("returns a reply within the budget whole", () => {
    expect(limitReply("x".repeat(128 * 1024))).toBe("x".repeat(128 * 1024));
  });

  it("keeps the end of a longer one and says so", () => {
    const reply = limitReply("line\n".repeat(40_000) + "the end");
    expect(reply).toMatch(/^\[output truncated: showing last \d+ of 200007 bytes\]\nline\n/);
    expect(reply).toMatch(/the end$/);
    expect(reply.length).toBeLessThan(129 * 1024);
  });

  it("hides a password before the cut, wherever the cut falls in it", () => {
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "100");
    for (let after = 70; after <= 100; after++) {
      const reply = limitReply("x".repeat(300) + SECRET + "z".repeat(after));
      expect(reply).not.toContain(SECRET.slice(-6));
    }
  });

  it("reports JSON that is too long instead of returning a piece of it", () => {
    expect(() => limitReply(JSON.stringify(["x".repeat(200_000)]))).toThrow("larger than HOMELAB_MAX_OUTPUT_BYTES");
  });

  it("leaves room to read a reply that a tool shortens", async () => {
    expect(maxReadBytes()).toBe(1024 * 1024);
    await withOutputBudget(8, async () => expect(maxReadBytes()).toBe(1024 * 1024));
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "4194304");
    expect(maxReadBytes()).toBe(4 * 1024 * 1024);
  });

  it("gives every node its share, with its heading", async () => {
    vi.stubEnv("HOMELAB_PI_HOST", "pi.example");
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas.example" } }));
    const result = await forNodes("all", async (node) => "line\n".repeat(40_000) + `end of ${node ?? "default"}`);
    const text = result.content[0].text;
    expect(text).toMatch(/^2 of 2 nodes responded\./);
    expect(text).toContain("=== default (pi.example) ===\n[output truncated:");
    expect(text).toContain("=== nas (nas.example) ===\n[output truncated:");
    expect(text).toContain("end of default");
    expect(text).toContain("end of nas");
    expect(text.length).toBeLessThan(129 * 1024);
  });
});

describe("TailBuffer", () => {
  it("drops the start of a long line, where the cut can leave the end of a password", () => {
    const buffer = new TailBuffer(20_000);
    buffer.push(Buffer.from("x".repeat(9_000) + SECRET + "z".repeat(20_000 - 8)));
    expect(buffer.toString()).not.toContain(SECRET.slice(-8));
    expect(buffer.toString()).toMatch(/z{1000}$/);
  });
});
