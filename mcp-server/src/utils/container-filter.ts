import { sh, type ShellCommand } from "./shell.js";

/**
 * `docker ps` filter that matches one container by its exact name.
 *
 * docker's name filter is a regex substring match ("grafana" also matches
 * "grafana-renderer"), so the name is escaped and anchored. Names may carry a
 * leading "/".
 */
export function exactNameFilter(name: string): ShellCommand {
  const exact = `^/?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
  return sh`--filter ${`name=${exact}`}`;
}
