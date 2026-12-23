import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * A scripted stand-in for ssh2's Client. Each test sets `state.behavior` to
 * drive connect errors, exec results, exit codes and signals.
 */
interface Behavior {
  connectError?: Error & { level?: string };
  execError?: Error;
  stdout?: string[];
  stderr?: string[];
  exitCode?: number | null;
  /** Emit "close" with exactly these arguments instead of (exitCode, signal). */
  closeArgs?: unknown[];
  signal?: string | null;
  hang?: boolean;
  /** Never emit ready or error after connect (a host that does not answer). */
  noReady?: boolean;
}

const state = vi.hoisted(() => ({
  behavior: {} as Behavior,
  ended: 0,
  stdin: undefined as string | undefined,
  signals: [] as string[],
  connectConfig: undefined as { port?: number } | undefined,
}));

vi.mock("ssh2", async () => {
  const { EventEmitter } = await import("node:events");

  class FakeStream extends EventEmitter {
    stderr = new EventEmitter();
    end(input: string) {
      state.stdin = input;
    }
    signal(name: string) {
      state.signals.push(name);
    }
    close() {}
  }

  class Client extends EventEmitter {
    connect(config: { port?: number }) {
      state.connectConfig = config;
      const b = state.behavior;
      queueMicrotask(() => {
        if (b.noReady) return;
        if (b.connectError) this.emit("error", b.connectError);
        else this.emit("ready");
      });
      return this;
    }
    exec(_cmd: string, cb: (err: Error | undefined, stream: FakeStream) => void) {
      const b = state.behavior;
      if (b.execError) {
        cb(b.execError, new FakeStream());
        return;
      }
      const stream = new FakeStream();
      cb(undefined, stream);
      if (b.hang) return;
      queueMicrotask(() => {
        for (const chunk of b.stdout ?? []) stream.emit("data", Buffer.from(chunk));
        for (const chunk of b.stderr ?? []) stream.stderr.emit("data", Buffer.from(chunk));
        if (b.closeArgs) stream.emit("close", ...b.closeArgs);
        else stream.emit("close", b.exitCode === undefined ? 0 : b.exitCode, b.signal ?? null);
      });
    }
    end() {
      state.ended++;
    }
  }
  return { Client };
});

import { userCommandLine } from "../shell.js";
import { execSSH, errorResponse } from "../ssh-api.js";
import {
  SSHAuthError,
  SSHConnectionError,
  SSHTimeoutError,
  CommandFailedError,
  SSHError,
  UnsafeCommandError,
} from "../errors.js";

beforeEach(() => {
  state.behavior = {};
  state.ended = 0;
  state.stdin = undefined;
  state.signals.length = 0;
  delete process.env.HOMELAB_DRY_RUN;
  delete process.env.HOMELAB_PI_KEY_PATH;
  delete process.env.HOMELAB_NODES;
  // A pin, so the tests do not read this user's known_hosts; host-key.test.ts covers the check.
  vi.stubEnv("HOMELAB_PI_HOST_KEY", `SHA256:${"A".repeat(43)}`);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("execSSH command guard order outside dry-run", () => {
  beforeEach(() => {
    state.connectConfig = undefined;
  });

  it("refuses an unsafe command before connecting", async () => {
    const err = await execSSH(userCommandLine("rm -rf /")).catch((e) => e);
    expect(err).toBeInstanceOf(UnsafeCommandError);
    expect(state.connectConfig).toBeUndefined();
  });

  it("refuses an unsafe command before reading the private key", async () => {
    vi.stubEnv("HOMELAB_PI_KEY_PATH", "/nonexistent/key/for/guard-test");
    const err = await execSSH(userCommandLine("rm -rf /")).catch((e) => e);
    expect(err).toBeInstanceOf(UnsafeCommandError);
    expect(state.connectConfig).toBeUndefined();
  });

  it("connects when HOMELAB_ALLOW_DANGEROUS_COMMANDS=true", async () => {
    vi.stubEnv("HOMELAB_ALLOW_DANGEROUS_COMMANDS", "true");
    state.behavior = { stdout: ["done"], exitCode: 0 };
    await expect(execSSH(userCommandLine("rm -rf /"))).resolves.toBe("done");
    expect(state.connectConfig).toBeDefined();
  });

  it("maps a client-timeout error to SSHConnectionError", async () => {
    state.behavior = { connectError: Object.assign(new Error("Timed out while waiting for handshake"), { level: "client-timeout" }) };
    await expect(execSSH(userCommandLine("echo ok"))).rejects.toBeInstanceOf(SSHConnectionError);
  });

  it("reports a connect-phase timeout as a connection timeout", async () => {
    state.behavior = { noReady: true };
    const err = await execSSH(userCommandLine("echo ok"), undefined, { timeoutMs: 20 }).catch((e) => e);
    expect(err).toBeInstanceOf(SSHTimeoutError);
    expect(err.message).toBe("SSH connection timed out after 20ms.");
  });
});

describe("execSSH with a mocked SSH client", () => {
  it("writes optional stdin, including empty input, and leaves other channels open", async () => {
    await execSSH(userCommandLine("cat"));
    expect(state.stdin).toBeUndefined();
    await execSSH(userCommandLine("cat").withInput("", "test data"));
    expect(state.stdin).toBe("");
    await execSSH(userCommandLine("cat").withInput("台北\n'$(literal)'", "test data"));
    expect(state.stdin).toBe("台北\n'$(literal)'");
  });

  it("does not send stdin in dry-run mode", async () => {
    vi.stubEnv("HOMELAB_DRY_RUN", "true");
    await expect(execSSH(userCommandLine("cat").withInput("private payload", "test data"))).rejects.toThrow(/dry-run/);
    expect(state.stdin).toBeUndefined();
  });

  it("resolves trimmed stdout on exit 0", async () => {
    state.behavior = { stdout: ["hello ", "world\n"], exitCode: 0 };
    await expect(execSSH(userCommandLine("echo hi"))).resolves.toBe("hello world");
    expect(state.ended).toBeGreaterThan(0);
  });

  it("rejects with CommandFailedError carrying stderr on non-zero exit", async () => {
    state.behavior = { stderr: ["boom\n"], exitCode: 3 };
    const err = await execSSH(userCommandLine("false")).catch((e) => e);
    expect(err).toBeInstanceOf(CommandFailedError);
    expect(err.exitCode).toBe(3);
    expect(err.message).toBe("boom");
  });

  it("rejects when the remote command is killed by a signal", async () => {
    state.behavior = { stdout: ["partial"], exitCode: null, signal: "KILL" };
    const err = await execSSH(userCommandLine("big-job")).catch((e) => e);
    expect(err).toBeInstanceOf(CommandFailedError);
    expect(err.message).toContain("terminated by signal KILL");
    expect(err.message).toContain("partial");
  });

  it.each([[[]], [[null]], [[undefined, null]]])(
    "rejects a channel that closes without an exit status (close args %j)",
    async (closeArgs) => {
      state.behavior = { stdout: ["half a backup"], closeArgs };
      const err = await execSSH(userCommandLine("restic backup /")).catch((e) => e);
      expect(err).toBeInstanceOf(CommandFailedError);
      expect(err.message).toContain("half a backup");
      expect(err.message).toContain("Connection closed before the remote command reported an exit status");
    },
  );

  it.each([undefined, [" \n"]])("keeps merged stdout when stderr is %j", async (stderr) => {
    state.behavior = { stdout: ["invalid compose", " file\n"], stderr, exitCode: 1 };
    const err = await execSSH(userCommandLine("docker compose config 2>&1")).catch((e) => e);
    expect(err).toBeInstanceOf(CommandFailedError);
    expect(err.exitCode).toBe(1);
    expect(err.message).toBe("invalid compose file");
    expect(errorResponse(err).content[0].text).toContain("invalid compose file");
  });

  it("prefers stderr when both streams contain output", async () => {
    state.behavior = { stdout: ["progress"], stderr: ["permission denied\n"], exitCode: 1 };
    const err = await execSSH(userCommandLine("job")).catch((e) => e);
    expect(err.message).toBe("permission denied");
  });

  it("retains the bounded stdout tail on failure", async () => {
    state.behavior = { stdout: ["x".repeat(1024 * 1024), "\nfinal diagnostic\n"], exitCode: 1 };
    const err = await execSSH(userCommandLine("job 2>&1")).catch((e) => e);
    expect(err.message).toContain("[output truncated:");
    expect(err.message).toMatch(/final diagnostic$/);
    expect(err.message.length).toBeLessThan(1024 * 1024 + 100);
  });

  it("reads more than a tool may return, so the tool can parse and shorten it", async () => {
    vi.stubEnv("HOMELAB_MAX_OUTPUT_BYTES", "1000");
    state.behavior = { stdout: ["x".repeat(300_000)], exitCode: 0 };
    expect(await execSSH(userCommandLine("job"))).toHaveLength(300_000);
  });

  it("keeps the exit-code fallback when both streams are empty", async () => {
    state.behavior = { exitCode: 7 };
    const err = await execSSH(userCommandLine("job")).catch((e) => e);
    expect(err.message).toBe("Command exited with code 7");
  });

  it("connects on the configured SSH port", async () => {
    vi.stubEnv("HOMELAB_PI_PORT", "2222");
    state.behavior = { stdout: ["ok"] };
    await execSSH(userCommandLine("true"));
    expect(state.connectConfig?.port).toBe(2222);
  });

  it("maps exec channel errors to SSHError", async () => {
    state.behavior = { execError: new Error("channel open failure") };
    const err = await execSSH(userCommandLine("echo ok")).catch((e) => e);
    expect(err).toBeInstanceOf(SSHError);
    expect(err.message).toBe("channel open failure");
  });

  it("maps authentication failures to SSHAuthError", async () => {
    state.behavior = { connectError: new Error("All configured authentication methods failed") };
    await expect(execSSH(userCommandLine("echo ok"))).rejects.toBeInstanceOf(SSHAuthError);
  });

  it.each(["connect ECONNREFUSED", "getaddrinfo ENOTFOUND pi", "connect ETIMEDOUT"])(
    "maps %j to SSHConnectionError",
    async (message) => {
      state.behavior = { connectError: new Error(message) };
      await expect(execSSH(userCommandLine("echo ok"))).rejects.toBeInstanceOf(SSHConnectionError);
    },
  );

  it("names the failing registry node in authentication and connection hints", async () => {
    vi.stubEnv("HOMELAB_NODES", JSON.stringify({ nas: { host: "nas.test", user: "reader" } }));
    for (const message of ["authentication failed", "connect ECONNREFUSED"]) {
      state.behavior = { connectError: new Error(message) };
      const err = await execSSH(userCommandLine("echo ok"), "nas").catch((e) => e);
      const text = errorResponse(err).content[0].text;
      expect(text).toContain("reader@nas.test");
      expect(text).toContain('"nas" entry in HOMELAB_NODES');
    }
  });

  it("maps other client errors to SSHError", async () => {
    state.behavior = { connectError: new Error("Handshake failed") };
    const err = await execSSH(userCommandLine("echo ok")).catch((e) => e);
    expect(err).toBeInstanceOf(SSHError);
    expect(err.message).toBe("Handshake failed");
  });

  it("times out, signals the remote command and reports it may still be running", async () => {
    vi.useFakeTimers();
    state.behavior = { hang: true };
    const pending = execSSH(userCommandLine("sleep 999"), undefined, { timeoutMs: 5_000 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(5_001);
    const err = await pending;
    expect(err).toBeInstanceOf(SSHTimeoutError);
    expect(err.message).toContain("may still be running");
    expect(state.signals).toContain("TERM");
    expect(state.ended).toBeGreaterThan(0);
  });

  it("rejects in dry-run mode for an unknown node", async () => {
    process.env.HOMELAB_DRY_RUN = "true";
    await expect(execSSH(userCommandLine("echo ok"), "typo")).rejects.toThrow(/Unknown node "typo"/);
  });
});

describe("errorResponse", () => {
  const text = (r: ReturnType<typeof errorResponse>) => r.content[0].text;

  it("adds a suggestion for each SSH error class", () => {
    expect(text(errorResponse(new SSHConnectionError("pi")))).toContain("Suggestion: Check that the Pi is powered on");
    expect(text(errorResponse(new SSHAuthError()))).toContain("Suggestion: Verify HOMELAB_PI_KEY_PATH");
    expect(text(errorResponse(new SSHTimeoutError(1000)))).toContain("Suggestion: The Pi may be under heavy load");
    expect(text(errorResponse(new CommandFailedError("ls", 2, "nope")))).toContain("Suggestion: The command failed");
  });

  it("handles plain errors and unknown values", () => {
    expect(text(errorResponse(new Error("plain")))).toBe("plain");
    expect(text(errorResponse("weird"))).toBe("An unknown error occurred.");
    expect(errorResponse("weird").isError).toBe(true);
  });
});
