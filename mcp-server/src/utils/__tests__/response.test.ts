import { describe, it, expect } from "vitest";
import { errorResponse, DRY_RUN_NOTE } from "../response.js";
import { TailBuffer, TRUNCATION_MARKER } from "../output.js";
import { completeJson } from "../json-output.js";
import {
  SSHError,
  SSHConnectionError,
  SSHAuthError,
  SSHTimeoutError,
  CommandFailedError,
  DryRunError,
} from "../errors.js";

const text = (r: { content: { text: string }[] }) => r.content[0].text;

describe("errorResponse", () => {
  it("turns a dry run into a normal result", () => {
    const r = errorResponse(new DryRunError("raspberrypi.local", "uptime"));
    expect(r.isError).toBeUndefined();
    expect(text(r)).toContain("uptime");
    expect(text(r).endsWith(DRY_RUN_NOTE)).toBe(true);
  });

  it.each([
    [new SSHConnectionError("pi@raspberrypi.local"), "HOMELAB_PI_HOST"],
    [new SSHConnectionError("pi@nas.local", "nas"), 'the "nas" entry in HOMELAB_NODES'],
    [new SSHAuthError(undefined, undefined, "pi@raspberrypi.local"), "HOMELAB_PI_KEY_PATH"],
    [new SSHAuthError(undefined, "nas", "pi@nas.local"), 'keyPath in the "nas" entry'],
    [new SSHTimeoutError(1000), "heavy load"],
    [new CommandFailedError("false", 1, "boom"), "Check the error output above"],
  ] as const)("names the error and suggests a fix for %s", (error, hint) => {
    const r = errorResponse(error);
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(new RegExp(`^\\[${error.name}\\] `));
    expect(text(r)).toContain(`Suggestion: ${""}`);
    expect(text(r)).toContain(hint);
  });

  it("shows the command for a failed command, and plain messages for other errors", () => {
    expect(text(errorResponse(new CommandFailedError("ls /nope", 2, "No such file")))).toContain("Command: ls /nope");
    expect(text(errorResponse(new SSHError("odd")))).toBe("[SSHError] odd");
    expect(text(errorResponse(new Error("plain")))).toBe("plain");
    expect(text(errorResponse("weird"))).toBe("An unknown error occurred.");
  });
});

describe("TailBuffer and completeJson", () => {
  it("starts at a whole line after a cut", () => {
    const buf = new TailBuffer(10_000);
    buf.push(Buffer.from(`${"x".repeat(5000)}half a line\n${"y".repeat(9_990)}\n`));
    expect(buf.toString().split("\n").slice(1).join("\n")).toBe(`${"y".repeat(9_990)}\n`);
  });

  it("marks a cut with TRUNCATION_MARKER, which completeJson refuses", () => {
    const buf = new TailBuffer(8);
    buf.push(Buffer.from('{"items":[1,2,3,4,5]}'));
    const out = buf.toString();
    expect(out.startsWith(TRUNCATION_MARKER)).toBe(true);
    expect(() => completeJson(out)).toThrow(/\(21 bytes\) was larger than HOMELAB_MAX_OUTPUT_BYTES/);
  });

  it("leaves output under the limit alone", () => {
    const buf = new TailBuffer(100);
    buf.push(Buffer.from('{"ok":true}'));
    expect(completeJson(buf.toString())).toBe('{"ok":true}');
  });
});
