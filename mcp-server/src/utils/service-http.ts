/**
 * Shared helpers for tools that call a service's HTTP API with curl on the
 * node: port and credential lookup (per-node overridable via HOMELAB_NODES
 * env), Nginx Proxy Manager login, and curl exit-code mapping.
 */
import { execSSH, nodeSetting } from "./ssh-api.js";
import { errorResponse } from "./response.js";
import { CommandFailedError } from "./errors.js";
import { NOTHING, sh, type ShellCommand } from "./shell.js";

/**
 * Percent-encode a URL query value, including ! ' ( ) * which
 * encodeURIComponent leaves as they are.
 */
export function encodeQueryValue(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export interface ServiceDef {
  /** Human-readable service name used in messages. */
  name: string;
  /** Env var that overrides the port. */
  portEnv: string;
  defaultPort: number;
  /** Appended to HTTP-error (curl exit 22) messages, e.g. which credentials to check. */
  authHint?: string;
}

export const SERVICES = {
  adguard: {
    name: "AdGuard Home",
    portEnv: "HOMELAB_ADGUARD_PORT",
    defaultPort: 3000,
    authHint:
      "Check authentication -- set HOMELAB_ADGUARD_USER and HOMELAB_ADGUARD_PASSWORD. Also check the port: " +
      "AdGuard Home and Grafana both default to 3000, so if Grafana uses it, " +
      "set HOMELAB_ADGUARD_PORT to the AdGuard web UI port.",
  },
  grafana: {
    name: "Grafana",
    portEnv: "HOMELAB_GRAFANA_PORT",
    defaultPort: 3000,
    authHint:
      "Check authentication -- set HOMELAB_GRAFANA_TOKEN (API key) or HOMELAB_GRAFANA_USER/HOMELAB_GRAFANA_PASSWORD.",
  },
  npm: {
    name: "Nginx Proxy Manager",
    portEnv: "HOMELAB_NPM_PORT",
    defaultPort: 81,
    authHint: "Check authentication -- set HOMELAB_NPM_EMAIL and HOMELAB_NPM_PASSWORD.",
  },
  prometheus: { name: "Prometheus", portEnv: "HOMELAB_PROMETHEUS_PORT", defaultPort: 9090 },
  alertmanager: { name: "Alertmanager", portEnv: "HOMELAB_ALERTMANAGER_PORT", defaultPort: 9093 },
  uptimeKuma: { name: "Uptime Kuma", portEnv: "HOMELAB_UPTIME_KUMA_PORT", defaultPort: 3001 },
  speedtest: {
    name: "Speedtest Tracker",
    portEnv: "HOMELAB_SPEEDTEST_PORT",
    defaultPort: 8765,
    authHint: "Check HOMELAB_SPEEDTEST_TOKEN and its results:read permission.",
  },
  ntfy: { name: "Ntfy", portEnv: "HOMELAB_NTFY_PORT", defaultPort: 8080 },
} satisfies Record<string, ServiceDef>;

/** Read a HOMELAB_* setting for a node, falling back to `fallback`. */
export function setting(node: string | undefined, key: string, fallback: string): string;
export function setting(node: string | undefined, key: string): string | undefined;
export function setting(node: string | undefined, key: string, fallback?: string): string | undefined {
  return nodeSetting(node, key) ?? fallback;
}

/** Resolve and validate a service port (env override, per-node overridable). */
export function servicePort(service: ServiceDef, node?: string): number {
  const raw = nodeSetting(node, service.portEnv);
  if (raw === undefined) return service.defaultPort;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${service.portEnv} must be a port number between 1 and 65535.`);
  }
  return port;
}

/** A curl config line; the value is quoted the way curl's config parser reads it. */
function configLine(option: "user" | "header", value: string): string {
  const escapes: Record<string, string> = { "\n": "\\n", "\r": "\\r", "\t": "\\t", "\v": "\\v" };
  if (value.includes("\0")) throw new Error("A credential cannot contain NUL characters.");
  return `${option} = "${value.replace(/[\\"]/g, "\\$&").replace(/[\n\r\t\v]/g, (c) => escapes[c])}"`;
}

/** Basic auth for AdGuard Home, as a curl config line. */
export function adguardAuth(node?: string): string {
  const user = setting(node, "HOMELAB_ADGUARD_USER", "admin");
  const password = setting(node, "HOMELAB_ADGUARD_PASSWORD", "admin");
  return configLine("user", `${user}:${password}`);
}

/** Bearer auth, as a curl config line. */
export function bearerAuth(token: string): string {
  // One header line; a line break in the setting is a paste accident.
  return configLine("header", `Authorization: Bearer ${token.trim()}`);
}

/** Bearer token (preferred) or basic auth for Grafana, as a curl config line. */
export function grafanaAuth(node?: string): string {
  const token = setting(node, "HOMELAB_GRAFANA_TOKEN");
  if (token) return bearerAuth(token);
  const user = setting(node, "HOMELAB_GRAFANA_USER", "admin");
  const password = setting(node, "HOMELAB_GRAFANA_PASSWORD", "admin");
  return configLine("user", `${user}:${password}`);
}

export interface CurlRequest {
  url: string;
  /** Config line from adguardAuth, grafanaAuth or bearerAuth. */
  auth?: string;
  /** JSON body for a POST; `note` describes it in previews and dry runs. */
  post?: { body: string; note: string };
  /** Further options, for example a header. */
  options?: ShellCommand;
}

const CREDENTIALS_NOTE = "credentials, not shown";

/**
 * A curl call on the node. Credentials and bodies travel on standard input,
 * never as arguments, because arguments are visible to every user of the
 * node in its process list. -q ignores a curlrc on the node, which could
 * follow redirects with the credentials or print them.
 */
export function curlRequest({ url, auth, post, options = NOTHING }: CurlRequest): ShellCommand {
  if (!post) {
    if (!auth) return sh`curl -q -sf ${options} ${url}`;
    return sh`curl -q -sf -K - ${options} ${url}`.withInput(`${auth}\n`, CREDENTIALS_NOTE);
  }
  const send = sh`-X POST -H 'Content-Type: application/json' --data-binary @- ${options} ${url}`;
  if (!auth) return sh`curl -q -sf ${send}`.withInput(post.body, post.note);
  // The first input line is the config; read leaves the body for curl. The
  // shell's own printf hands the config over on descriptor 3.
  return sh`IFS= read -r auth; { printf '%s\n' "$auth" | curl -q -sf -K /dev/fd/3 ${send} 3<&0 0<&4; } 4<&0`.withInput(
    `${auth}\n${post.body}`,
    `${CREDENTIALS_NOTE}; ${post.note}`,
  );
}

/** Exit status of the NPM script when the login response has no token. */
export const NPM_NO_TOKEN_EXIT = 65;

/**
 * Remote script that logs in to Nginx Proxy Manager and GETs `path` with
 * the token in the same SSH session, so each NPM call is one round trip.
 * The login and the token both reach curl on standard input. curl failures
 * keep their exit status (7, 22, 28) for curlErrorResponse.
 */
export function npmGetCommand(path: string, port: number, node?: string): ShellCommand {
  const base = `http://localhost:${port}/api`;
  const login = curlRequest({
    url: `${base}/tokens`,
    post: {
      body: JSON.stringify({
        identity: setting(node, "HOMELAB_NPM_EMAIL", "admin@example.com"),
        secret: setting(node, "HOMELAB_NPM_PASSWORD", "changeme"),
      }),
      note: CREDENTIALS_NOTE,
    },
  });
  return sh`resp=$(${login}) || exit $?; token=$(printf '%s' "$resp" | sed -n 's,.*"token" *: *"\\([A-Za-z0-9._~+/=-]*\\)".*,\\1,p'); if [ -z "$token" ]; then echo 'Nginx Proxy Manager login returned no token. Check HOMELAB_NPM_EMAIL and HOMELAB_NPM_PASSWORD.' >&2; exit ${NPM_NO_TOKEN_EXIT}; fi; printf 'header = "Authorization: Bearer %s"\\n' "$token" | curl -q -sf -K - ${`${base}${path}`}`;
}

/** Log in to Nginx Proxy Manager and GET an API path in one SSH round trip. */
export function npmGet(path: string, port: number, node?: string): Promise<string> {
  return execSSH(npmGetCommand(path, port, node), node);
}

export interface CurlErrorOptions {
  /** Replaces the default HTTP-error (exit 22) message. */
  httpError?: string;
}

/**
 * Map curl failures to actionable messages: exit 7 (cannot connect),
 * 22 (HTTP error), 28 (timeout), and unparseable JSON responses. Anything
 * else goes through errorResponse unchanged.
 */
export function curlErrorResponse(
  error: unknown,
  service: ServiceDef,
  port: number,
  options: CurlErrorOptions = {},
) {
  if (error instanceof CommandFailedError) {
    if (error.exitCode === 7) {
      return errorResponse(
        new Error(
          `Could not connect to ${service.name} on port ${port}. Is it running? ` +
            `Set ${service.portEnv} if using a non-default port.`,
        ),
      );
    }
    if (error.exitCode === 22) {
      return errorResponse(
        new Error(
          options.httpError ??
            `${service.name} on port ${port} returned an HTTP error.` +
              (service.authHint ? ` ${service.authHint}` : ""),
        ),
      );
    }
    if (error.exitCode === 28) {
      return errorResponse(
        new Error(`${service.name} on port ${port} did not respond in time.`),
      );
    }
  }
  if (error instanceof SyntaxError) {
    return errorResponse(
      new Error(
        `Unexpected (non-JSON) response from ${service.name} on port ${port}.` +
          (service.authHint ? ` ${service.authHint}` : ""),
      ),
    );
  }
  return errorResponse(error);
}
