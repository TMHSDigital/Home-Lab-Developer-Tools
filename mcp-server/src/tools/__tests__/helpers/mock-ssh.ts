import { afterEach, beforeEach, vi, type MockedFunction } from "vitest";
import { ShellCommand } from "../../../utils/shell.js";

type SSHModule = typeof import("../../../utils/ssh-api.js");

function trimmed(args: unknown[]): unknown[] {
  while (args.at(-1) === undefined) args.pop();
  return args;
}

/**
 * Keep config, guards, timeouts and error handling real; replace only
 * transport. Like the real execSSH, the mock refuses plain strings; it
 * records each command as its text, and its input as options.stdin.
 */
export function mockSSHModule(actual: SSHModule) {
  const execSSH = new Proxy(vi.fn<SSHModule["execSSH"]>(), {
    apply(target, self, [command, node, options]: unknown[]) {
      if (!ShellCommand.is(command)) throw new Error("execSSH needs a command built with sh");
      return Reflect.apply(target, self, trimmed([
        String(command),
        node,
        command.input ? { ...(options as object), stdin: command.input.text } : options,
      ]));
    },
  });
  return { ...actual, execSSH };
}

/** Reset queued replies and implementations even after a failed assertion. */
export function useSSHMock(exec: MockedFunction<SSHModule["execSSH"]>, nodes: Record<string, unknown> = {}) {
  let savedEnv: Record<string, string> = {};
  const homelabKeys = () => Object.keys(process.env).filter((key) => key.startsWith("HOMELAB_"));
  beforeEach(() => {
    exec.mockReset();
    savedEnv = Object.fromEntries(homelabKeys().map((key) => [key, process.env[key]!]));
    for (const key of homelabKeys()) delete process.env[key];
    process.env.HOMELAB_PI_HOST = "raspberrypi.local";
    process.env.HOMELAB_PI_USER = "pi";
    process.env.HOMELAB_NODES = JSON.stringify(nodes);
  });
  afterEach(() => {
    exec.mockReset();
    vi.unstubAllEnvs();
    for (const key of homelabKeys()) delete process.env[key];
    Object.assign(process.env, savedEnv);
  });
}
