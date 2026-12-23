import { describe, expect, it, vi } from "vitest";
import { maxOutputBytes, withOutputBudget } from "../output.js";

describe("output budgets", () => {
  it("defaults to 128 KiB and honors the configured limit", () => {
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "");
    expect(maxOutputBytes()).toBe(128 * 1024);
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "1000");
    expect(maxOutputBytes()).toBe(1000);
    vi.unstubAllEnvs();
  });
  it("isolates concurrent node budgets and restores the caller", async () => {
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "1000");
    const values = await Promise.all([2, 4].map((n) =>
      withOutputBudget(n, async () => {
        await Promise.resolve();
        return maxOutputBytes();
      }),
    ));
    expect(values).toEqual([500, 250]);
    expect(maxOutputBytes()).toBe(1000);
    vi.unstubAllEnvs();
  });
});
