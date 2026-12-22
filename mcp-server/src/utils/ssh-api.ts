import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client, type ServerHostKeyAlgorithm } from "ssh2";
import {
  SSHError,
  SSHConnectionError,
  SSHAuthError,
  SSHTimeoutError,
  CommandFailedError,
  DryRunError,
} from "./errors.js";
import { hostKeyCheck } from "./host-key.js";
import { assertCommandSafe } from "./command-guard.js";
import { TailBuffer, maxOutputBytes } from "./output.js";
import { ShellCommand } from "./shell.js";

// Moved to their own modules; re-exported so existing imports keep working.
export { assertCommandSafe } from "./command-guard.js";
export { TailBuffer, maxOutputBytes, TRUNCATION_MARKER } from "./output.js";
export { errorResponse, getErrorSuggestion, DRY_RUN_NOTE, type TextResult } from "./response.js";

const CONNECT_TIMEOUT_MS = 10_000;
const DEFAULT_EXEC_TIMEOUT_MS = 30_000;

/** Timeout budgets for tools that run long remote operations. */
export const TIMEOUTS = {
  /** apt upgrade, compose pull, image scans, volume backups. */
  long: 30 * 60_000,
  /** restic backup/restore runs. */
  backup: 60 * 60_000,
  /** compose up/down, apt update, cert renewal, disk walks, log searches. */
  medium: 5 * 60_000,
} as const;

export interface ExecOptions {
  /** Overall timeout (connect + command) in milliseconds. */
  timeoutMs?: number;
}

/**
 * Default exec timeout. HOMELAB_SSH_TIMEOUT_MS overrides the 30s default for
 * tools that do not set their own budget.
 */
export function defaultExecTimeoutMs(): number {
  const raw = process.env.HOMELAB_SSH_TIMEOUT_MS;
  if (!raw) return DEFAULT_EXEC_TIMEOUT_MS;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_EXEC_TIMEOUT_MS;
}

export interface NodeConfig {
  host: string;
  username: string;
  keyPath: string;
  /** SSH port (HOMELAB_PI_PORT for the default node, "port" in HOMELAB_NODES; default 22). */
  port: number;
  /** Pinned SSH host key (HOMELAB_PI_HOST_KEY, "hostKey" in HOMELAB_NODES); empty means known_hosts decides. */
  hostKey: string;
  /** Per-node overrides for HOMELAB_* settings (compose dir, backup repo, ports, ...). */
  env: Record<string, string>;
}

/** Parse an SSH port (number or numeric string); unset or empty means 22. */
export function parsePort(value: unknown, label: string): number {
  if (value === undefined || value === null || value === "") return 22;
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new SSHError(`${label}: SSH port must be an integer between 1 and 65535.`);
  }
  return n;
}

function getDefaultConfig(): NodeConfig {
  return {
    host: process.env.HOMELAB_PI_HOST || "raspberrypi.local",
    username: process.env.HOMELAB_PI_USER || "pi",
    keyPath: process.env.HOMELAB_PI_KEY_PATH || "",
    port: parsePort(process.env.HOMELAB_PI_PORT, "HOMELAB_PI_PORT"),
    hostKey: process.env.HOMELAB_PI_HOST_KEY || "",
    env: {},
  };
}

function optionalString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A pin that is present but unusable must not fall back to known_hosts. */
function parseHostKey(name: string, value: unknown): string {
  if (value === undefined || value === "") return "";
  const list = Array.isArray(value) ? value : [value];
  if (list.length === 0 || list.some((v) => typeof v !== "string" || !v.trim())) {
    throw new SSHError(`HOMELAB_NODES entry "${name}": "hostKey" must be a host key fingerprint or a list of them.`);
  }
  return list.join("\n");
}

const SETTING_KEY_RE = /^HOMELAB_[A-Z0-9_]+$/;

function parseNodeEnv(name: string, value: unknown): Record<string, string> {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new SSHError(`HOMELAB_NODES entry "${name}": "env" must be an object of HOMELAB_* settings.`);
  }
  const env: Record<string, string> = {};
  for (const [i, [key, v]] of Object.entries(value as Record<string, unknown>).entries()) {
    if (!SETTING_KEY_RE.test(key)) {
      throw new SSHError(`HOMELAB_NODES entry "${name}": key ${i + 1} in "env" must look like HOMELAB_*.`);
    }
    if (typeof v !== "string" && typeof v !== "number") {
      throw new SSHError(`HOMELAB_NODES entry "${name}": env value for ${key} must be a string or number.`);
    }
    env[key] = String(v);
  }
  return env;
}

/**
 * Resolve a HOMELAB_* setting for a node: the node's `env` override from
 * HOMELAB_NODES first, then the process environment.
 */
export function nodeSetting(node: string | undefined, key: string): string | undefined {
  const override = getNodeConfig(node).env[key];
  if (override !== undefined && override !== "") return override;
  const value = process.env[key];
  return value === undefined || value === "" ? undefined : value;
}

/**
 * Node names with a fixed meaning: "default" is the HOMELAB_PI_* node and
 * "all" asks read-only tools to fan out to every node.
 */
export const RESERVED_NODE_NAMES = ["default", "all"] as const;

/** Where JSON.parse gave up, without repeating any of the text. */
function jsonErrorPlace(raw: string, error: unknown): string {
  const message = (text: string): string => {
    try {
      JSON.parse(text);
      return "";
    } catch (err) {
      return err instanceof Error ? err.message : "";
    }
  };
  const reason = error instanceof Error ? error.message : "";
  let position = Number(/ at position (\d+)/.exec(reason)?.[1] ?? NaN);
  if (reason.startsWith("Unexpected token")) {
    // This message has no position: find the shortest start of the text that already fails this way.
    let low = 1;
    let high = raw.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (message(raw.slice(0, middle)).startsWith("Unexpected token")) high = middle;
      else low = middle + 1;
    }
    position = low - 1;
  }
  if (position >= raw.length || reason.startsWith("Unexpected end")) return "it ends too early; a quote or bracket is not closed";
  if (Number.isNaN(position)) return "check quotes, commas and brackets";
  const lines = raw.slice(0, position).split("\n");
  return `line ${lines.length}, column ${lines[lines.length - 1].length + 1}`;
}

/**
 * Parse HOMELAB_NODES. Invalid JSON, reserved names or entries without a
 * host raise an SSHError naming the problem instead of silently dropping
 * or shadowing nodes.
 */
function getNodesRegistry(): Map<string, NodeConfig> {
  const registry = new Map<string, NodeConfig>();
  const raw = process.env.HOMELAB_NODES;
  if (!raw || !raw.trim()) return registry;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // Never the parser's own message: it quotes the text around the error,
    // which can be a password from an "env" block.
    throw new SSHError(`HOMELAB_NODES is not valid JSON (${jsonErrorPlace(raw, err)}).`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new SSHError(
            'HOMELAB_NODES must be a JSON object mapping node names to {"host", "user", "keyPath", "port", "hostKey", "env"}.',
    );
  }

  for (const [name, cfg] of Object.entries(parsed as Record<string, unknown>)) {
    if ((RESERVED_NODE_NAMES as readonly string[]).includes(name)) {
      throw new SSHError(
        `HOMELAB_NODES entry "${name}" uses a reserved name ("default" is the HOMELAB_PI_* node, ` +
          '"all" targets every node). Rename it.',
      );
    }
    if (typeof cfg !== "object" || cfg === null || Array.isArray(cfg)) {
      throw new SSHError(`HOMELAB_NODES entry "${name}" must be an object.`);
    }
    const c = cfg as Record<string, unknown>;
    const host = optionalString(c.host).trim();
    if (!host) {
      throw new SSHError(`HOMELAB_NODES entry "${name}" is missing "host".`);
    }
    registry.set(name, {
      host,
      username: optionalString(c.user) || optionalString(c.username) || "pi",
      keyPath: optionalString(c.keyPath),
      port: parsePort(c.port, `HOMELAB_NODES entry "${name}"`),
      hostKey: parseHostKey(name, c.hostKey),
      env: parseNodeEnv(name, c.env),
    });
  }
  return registry;
}

export function getNodeConfig(node?: string): NodeConfig {
  if (!node || node === "default") return getDefaultConfig();

  const registry = getNodesRegistry();
  const cfg = registry.get(node);
  if (cfg) return cfg;

  throw new SSHError(
    `Unknown node "${node}". Available nodes: ${listNodes().map((n) => n.name).join(", ")}. ` +
      "Add nodes via HOMELAB_NODES.",
  );
}

export function listNodes(): { name: string; host: string; port: number }[] {
  const defaultCfg = getDefaultConfig();
  const nodes: { name: string; host: string; port: number }[] = [
    { name: "default", host: defaultCfg.host, port: defaultCfg.port },
  ];

  const registry = getNodesRegistry();
  for (const [name, cfg] of registry) {
    nodes.push({ name, host: cfg.host, port: cfg.port });
  }

  return nodes;
}

/**
 * Expand a leading "~" to the user's home directory. MCP clients and CI
 * runners pass env values literally (no shell), so "~/.ssh/id_ed25519"
 * would otherwise be treated as a relative path.
 */
export function expandHome(p: string): string {
  if (p === "~") return homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) {
    return join(homedir(), p.slice(2));
  }
  return p;
}

/** Read the private key, mapping file errors to a clear SSHAuthError. */
export function loadPrivateKey(keyPath: string): Buffer | undefined {
  if (!keyPath) return undefined;
  if (/PRIVATE KEY|[\r\n]|^[A-Za-z0-9+/=]{200,}$/.test(keyPath)) {
    throw new SSHAuthError(
      "HOMELAB_PI_KEY_PATH (or keyPath in HOMELAB_NODES) contains key text. Set it to the path to the key file, for example ~/.ssh/id_ed25519.",
    );
  }
  const resolved = expandHome(keyPath);
  try {
    return readFileSync(resolved);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new SSHAuthError(
      `Cannot read SSH private key at "${resolved}" (${reason}). ` +
        "Check HOMELAB_PI_KEY_PATH (or keyPath in HOMELAB_NODES).",
    );
  }
}

/** HOMELAB_DRY_RUN is enabled by "true", "1", "yes" or "on" (case-insensitive). */
export function isDryRun(): boolean {
  const raw = (process.env.HOMELAB_DRY_RUN ?? "").trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "yes" || raw === "on";
}

/** Run a command built with the `sh` template on a node; plain strings are refused. */
export async function execSSH(
  shellCommand: ShellCommand,
  node?: string,
  options: ExecOptions = {},
): Promise<string> {
  if (!ShellCommand.is(shellCommand)) throw new SSHError("Commands must be built with the sh template.");
  const command = shellCommand.toString();
  const timeoutMs = options.timeoutMs ?? defaultExecTimeoutMs();
  assertCommandSafe(command);

  if (isDryRun()) {
    throw new DryRunError(getNodeConfig(node).host, shellCommand.describe());
  }

  const { host, port, username, keyPath, hostKey } = getNodeConfig(node);
  // Read the key before arming the timer so a bad path fails fast and
  // does not leave a pending timeout behind.
  const privateKey = loadPrivateKey(keyPath);
  const hostCheck = hostKeyCheck({
    host,
    port,
    username,
    pin: hostKey,
    pinSetting: !node || node === "default" ? "HOMELAB_PI_HOST_KEY" : `"hostKey" of "${node}" in HOMELAB_NODES`,
    knownHosts: nodeSetting(node, "HOMELAB_KNOWN_HOSTS") ?? "",
  });

  return new Promise((resolve, reject) => {
    const conn = new Client();
    const maxBytes = maxOutputBytes();
    const stdout = new TailBuffer(maxBytes);
    const stderr = new TailBuffer(maxBytes);
    let timedOut = false;
    let started = false;
    let hostKeyError: Error | undefined;
    let activeStream: { signal?: (name: string) => unknown; close?: () => unknown } | null = null;

    const timer = setTimeout(() => {
      timedOut = true;
      if (activeStream) {
        // Best effort: ask the remote side to terminate the command before
        // dropping the connection. Not every SSH server honors signals.
        try {
          activeStream.signal?.("TERM");
        } catch {
          // ignore
        }
        try {
          activeStream.close?.();
        } catch {
          // ignore
        }
      }
      conn.end();
      reject(new SSHTimeoutError(timeoutMs, started));
    }, timeoutMs);

    conn
      .on("ready", () => {
        conn.exec(command, (err, stream) => {
          if (err) {
            clearTimeout(timer);
            conn.end();
            return reject(new SSHError(err.message, command));
          }
          started = true;
          activeStream = stream;

          stream
            .on("close", (code: number | null, signal?: string | null) => {
              clearTimeout(timer);
              conn.end();
              if (timedOut) return;

              if (signal) {
                // Killed by a signal (for example the OOM killer): partial
                // output must not be reported as success.
                reject(
                  new CommandFailedError(
                    command,
                    -1,
                    `${stderr.toString().trim() || stdout.toString().trim()}\nRemote command terminated by signal ${signal}`.trim(),
                  ),
                );
              } else if (code === null || code === undefined) {
                // The channel closed without an exit-status: the connection
                // dropped (reboot, sshd stopped) before the command finished.
                // Partial output must not be reported as success.
                const partial = stderr.toString().trim() || stdout.toString().trim();
                reject(
                  new CommandFailedError(
                    command,
                    -1,
                    `${partial}\nConnection closed before the remote command reported an exit status; it may not have finished.`.trim(),
                  ),
                );
              } else if (code !== 0) {
                // Commands using 2>&1 put their diagnostic in stdout. Both
                // streams are already bounded by TailBuffer.
                reject(new CommandFailedError(command, code, stderr.toString().trim() || stdout.toString().trim()));
              } else {
                resolve(stdout.toString().trim());
              }
            })
            .on("data", (data: Buffer) => {
              stdout.push(data);
            })
            .stderr.on("data", (data: Buffer) => {
              stderr.push(data);
            });
          if (shellCommand.input) stream.end(shellCommand.input.text);
        });
      })
      .on("error", (err: Error & { level?: string }) => {
        clearTimeout(timer);
        if (timedOut) return;

        if (hostKeyError) {
          reject(hostKeyError);
        } else if (
          err.message.includes("authentication") ||
          err.message.includes("All configured authentication methods failed")
        ) {
          reject(new SSHAuthError(undefined, node, `${username}@${host}`));
        } else if (
          err.message.includes("ECONNREFUSED") ||
          err.message.includes("ENOTFOUND") ||
          err.message.includes("ETIMEDOUT") ||
          err.level === "client-timeout"
        ) {
          reject(new SSHConnectionError(`${username}@${host}`, node));
        } else {
          reject(new SSHError(err.message));
        }
      })
      .connect({
        host,
        port,
        username,
        privateKey,
        // Runs before any login, so an unknown machine sees no key and no command.
        algorithms: { serverHostKey: hostCheck.algorithms as ServerHostKeyAlgorithm[] },
        hostVerifier: (key: Buffer) => {
          try {
            hostCheck.verify(key);
            return true;
          } catch (error) {
            hostKeyError = error instanceof Error ? error : new Error(String(error));
            return false;
          }
        },
        agent: process.env.SSH_AUTH_SOCK,
        readyTimeout: CONNECT_TIMEOUT_MS,
      });
  });
}
