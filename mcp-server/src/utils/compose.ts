import { nodeSetting } from "./ssh-api.js";
import { joinCommands, sh, type ShellCommand } from "./shell.js";
import { requiredPathSetting } from "./path-setting.js";

/**
 * Shared compose file selection for composeUp, composeDown, composePull and
 * composePs.
 *
 * Resolution order for the project's file list:
 * 1. HOMELAB_COMPOSE_FILES (comma-separated, used in the given order)
 * 2. Discovery in the compose directory on the node: compose.base.yml first,
 *    then the reference stack files in their historical order (monitoring,
 *    network, apps, security, storage, tools) when present, then any other
 *    compose.*.yml alphabetically. If none exist, the first of compose.yaml,
 *    compose.yml, docker-compose.yaml, docker-compose.yml is used.
 */

export const DEFAULT_COMPOSE_DIR = "/opt/homelab/docker";

/** Reference layout, in the order the files were always passed. */
export const KNOWN_STACK_FILES = [
  "compose.base.yml",
  "compose.monitoring.yml",
  "compose.network.yml",
  "compose.apps.yml",
  "compose.security.yml",
  "compose.storage.yml",
  "compose.tools.yml",
] as const;

/** Allowed characters for compose file names. */
const COMPOSE_FILE_RE = /^[A-Za-z0-9._/-]+$/;

/**
 * Whether a caller may name this stack file: a YAML file inside the compose
 * directory, or one the user listed in HOMELAB_COMPOSE_FILES.
 */
function allowedStack(file: string, configured: string[] | null): boolean {
  if (configured?.includes(file)) return true;
  return COMPOSE_FILE_RE.test(file) && /\.ya?ml$/i.test(file) && !/^[-/]/.test(file) && !file.split("/").includes("..");
}

/** The compose directory for a node, validated (HOMELAB_COMPOSE_DIR). */
export function composeDir(node?: string): string {
  return requiredPathSetting(node, "HOMELAB_COMPOSE_DIR", DEFAULT_COMPOSE_DIR);
}

/** Parse HOMELAB_COMPOSE_FILES; returns null when unset or empty. */
export function configuredComposeFiles(node?: string): string[] | null {
  const raw = nodeSetting(node, "HOMELAB_COMPOSE_FILES");
  if (!raw || !raw.trim()) return null;
  const files = raw
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);
  for (const [i, f] of files.entries()) {
    if (!COMPOSE_FILE_RE.test(f)) {
      throw new Error(
        `Invalid entry number ${i + 1} in HOMELAB_COMPOSE_FILES. Use file names relative to ` +
          "HOMELAB_COMPOSE_DIR (letters, digits, '.', '_', '-', '/').",
      );
    }
  }
  return files.length > 0 ? files : null;
}

/**
 * Snippet that puts "-f <file>" for the project's files into the positional
 * parameters, so names found on the node stay single words. Exits non-zero
 * with a clear message when no compose file is found.
 */
function projectFiles(dir: string, configured: string[] | null): ShellCommand {
  if (configured) return sh`set -- ${configured.map((f) => sh`-f ${f}`)}`;
  const missing = `No compose files found in ${dir}. Set HOMELAB_COMPOSE_FILES or HOMELAB_COMPOSE_DIR.`;
  return joinCommands(
    [
      sh`set --`,
      sh`for f in ${KNOWN_STACK_FILES}; do if [ -f "$f" ]; then set -- "$@" -f "$f"; fi; done`,
      sh`known=${KNOWN_STACK_FILES.join(" ")}; for f in compose.*.yml; do case " $known " in *" $f "*) continue;; esac; if [ -f "$f" ]; then set -- "$@" -f "$f"; fi; done`,
      sh`if [ "$#" -eq 0 ]; then for f in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do if [ -f "$f" ]; then set -- -f "$f"; break; fi; done; fi`,
      sh`if [ "$#" -eq 0 ]; then echo ${missing} >&2; exit 1; fi`,
    ],
    "; ",
  );
}

/** `docker compose` with the project's files, once for each action. */
function runActions(actions: ShellCommand[]): ShellCommand {
  return joinCommands(actions.map((a) => sh`docker compose "$@" ${a}`), " && ");
}

/**
 * Build the full remote command for the whole project: cd into the compose
 * dir, pick the files, and run `docker compose <files> <action>`. For a
 * subset of stack files use buildStackCommand.
 */
export function buildComposeCommand(action: ShellCommand, node?: string): ShellCommand {
  const dir = composeDir(node);
  return joinCommands(
    [sh`cd ${dir} || exit 1`, projectFiles(dir, configuredComposeFiles(node)), runActions([action])],
    "; ",
  );
}

/**
 * Build a command that acts on the services of the given stack files only.
 *
 * All stack files in the compose directory share one Compose project, so
 * running `up --remove-orphans` or `down` with a subset of files would treat
 * every other stack's containers as orphans (or take base services down).
 * Instead, the full project file list is passed so the project stays
 * complete, and each action targets only the services the stack files
 * define. Services from compose.base.yml are excluded unless it is one of
 * the requested stacks. Each action may use `$services`.
 */
export function buildStackCommand(actions: ShellCommand[], stacks: string[], node?: string): ShellCommand {
  const configured = configuredComposeFiles(node);
  for (const s of stacks) {
    if (!allowedStack(s, configured)) {
      throw new Error(
        `Invalid stack file "${s}". Use file names inside HOMELAB_COMPOSE_DIR ` +
          "(letters, digits, '.', '_', '-', '/').",
      );
    }
  }
  const dir = composeDir(node);
  const stackFlags = stacks.map((s) => sh`-f ${s}`);
  const services = stacks.includes("compose.base.yml")
    ? sh`services=$(docker compose ${stackFlags} config --services) || exit 1`
    : sh`if [ -f compose.base.yml ]; then services=$(docker compose -f compose.base.yml ${stackFlags} config --services) || exit 1; base=$(docker compose -f compose.base.yml config --services) || exit 1; services=$(printf '%s\\n' "$services" | grep -vxF -e "$base"); else services=$(docker compose ${stackFlags} config --services) || exit 1; fi`;

  return joinCommands(
    [
      sh`cd ${dir} || exit 1`,
      projectFiles(dir, configured),
      sh`for s in ${stacks}; do found=; for f in "$@"; do if [ "$f" = "$s" ]; then found=1; fi; done; if [ -z "$found" ]; then set -- "$@" -f "$s"; fi; done`,
      services,
      sh`if [ -z "$services" ]; then echo ${`No services found in ${stacks.join(", ")}.`} >&2; exit 1; fi`,
      runActions(actions),
    ],
    "; ",
  );
}

/** Compose service names: letters, digits, '.', '_', '-'. */
export const SERVICE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Build a command that acts on named services of the whole project. Each
 * name must exist in `docker compose config --services`; an unknown name
 * fails before any action runs. Each action may use `$services`.
 */
export function buildServiceCommand(actions: ShellCommand[], services: string[], node?: string): ShellCommand {
  if (services.length === 0) throw new Error("Give at least one service name.");
  for (const s of services) {
    if (!SERVICE_NAME_RE.test(s)) {
      throw new Error(`Invalid service name "${s}". Use letters, digits, '.', '_' and '-'.`);
    }
  }
  const dir = composeDir(node);
  return joinCommands(
    [
      sh`cd ${dir} || exit 1`,
      projectFiles(dir, configuredComposeFiles(node)),
      sh`known=$(docker compose "$@" config --services) || exit 1`,
      // Validated names without spaces, so $services splits into exactly these.
      sh`services=${[...new Set(services)].join(" ")}`,
      sh`for s in $services; do printf '%s\\n' "$known" | grep -qxF -e "$s" || { echo "Unknown service: $s. Known services: $(printf '%s' "$known" | tr '\\n' ' ')" >&2; exit 1; }; done`,
      runActions(actions),
    ],
    "; ",
  );
}
