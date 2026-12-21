import { shellQuote } from "./shell.js";

/**
 * `docker ps` filter that matches one container by its exact name.
 *
 * docker's name filter is a regex substring match ("grafana" also matches
 * "grafana-renderer"), so the name is escaped and anchored. Names may carry a
 * leading "/". The result is single-quoted for the remote shell.
 */
export function exactNameFilter(name: string): string {
  const exact = `^/?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
  return `--filter ${shellQuote(`name=${exact}`)}`;
}
