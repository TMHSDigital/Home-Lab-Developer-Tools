import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { sinceSchema, toDockerSince } from "../utils/since-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { containerSchema, NOTHING, optionalText, sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  pattern: z
    .string()
    .min(1)
    .describe("Case-insensitive extended regex (grep -E) to search for, e.g. \"OOM|killed|fatal\""),
  service: optionalText(containerSchema())
    .describe("Container name to search. Searches all containers, stopped ones included, if omitted"),
  lines: z
    .number()
    .int()
    .positive()
    .max(1000)
    .optional()
    .default(100)
    .describe("Maximum matching lines to return (per container when searching all)"),
  since: sinceSchema(
    "Only search logs newer than this (e.g. 30m, 24h, 7d, or an ISO date). Default 24h",
  )
    .optional()
    .default("24h"),
};

/**
 * Search every container in parallel (one docker logs per CPU core at a
 * time, instead of one after another), each into its own file, then print
 * the files in container order so sections never interleave.
 */
export function allContainersCommand(pat: ShellCommand, since: string, lines: number): ShellCommand {
  return sh`${pat}; export pat; d=$(mktemp -d) || exit 1; trap 'rm -rf "$d"' EXIT; docker ps -a --format '{{.Names}}' > "$d/names" || exit 1; xargs -P "$(nproc 2>/dev/null || echo 2)" -I{} sh -c 'docker logs --since "$3" -- "$1" 2>&1 | grep -iE -e "$pat" | tail -${lines} > "$2/$1.out"' _ {} "$d" ${since} < "$d/names"; while read -r name; do if [ -s "$d/$name.out" ]; then echo "=== $name ==="; cat "$d/$name.out"; echo; fi; done < "$d/names"`;
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_logSearch",
    {
      description: "Search Docker container logs, including stopped containers, with a case-insensitive extended regex (grep -E)",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        // The pattern travels base64-encoded and is decoded on the node, so
        // search text such as "poweroff" is data for grep, not part of the
        // command line the command guard inspects, and needs no shell quoting.
        const encoded = Buffer.from(args.pattern, "utf8").toString("base64");
        const pat = sh`pat=$(printf '%s' ${encoded} | base64 -d)`;
        // Bound the work: only read logs inside the time window instead of
        // every container's full history. -e keeps patterns that start with
        // "-" from being parsed as grep options.
        const since = toDockerSince(args.since);
        // The pipeline's status is tail's, so a missing container would look
        // like "no matches"; check that it exists first.
        const exists = args.service
          ? sh`docker inspect --type container -f . -- ${args.service} >/dev/null 2>&1 || { printf 'No such container: %s\\n' ${args.service} >&2; exit 1; }; `
          : NOTHING;
        const cmd = args.service
          ? sh`${exists}${pat}; docker logs --since ${since} -- ${args.service} 2>&1 | grep -iE -e "$pat" | tail -${args.lines}`
          : allContainersCommand(pat, since, args.lines);
        const output = await execSSH(cmd, args.node, { timeoutMs: TIMEOUTS.medium });
        return {
          content: [{
            type: "text" as const,
            text: output || `No matches found for pattern '${args.pattern}' in the last ${args.since}.`,
          }],
        };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
