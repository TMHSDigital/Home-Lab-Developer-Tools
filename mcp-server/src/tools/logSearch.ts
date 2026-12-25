import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, maxOutputBytes, TIMEOUTS } from "../utils/ssh-api.js";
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
    .describe("Maximum matching lines to return across all containers"),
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
  return sh`${pat}; export pat; limit=${lines}; budget=${maxOutputBytes()}; d=$(mktemp -d) || exit 1; trap 'rm -rf "$d"' EXIT;
docker ps -a --format '{{.Names}}' > "$d/names" || exit 1;
export LC_ALL=C;
awkProg='{
  i=(NR-1)%limit; text[i]=substr($0,1,512); cut[i]=(length($0)>512)
} END {
  start=(NR>limit ? NR-limit : 0);
  if (NR>limit) print "cut" > flag;
  for (n=start;n<NR;n++) {
    i=n%limit; print text[i] > out;
    if (cut[i]) print "cut" > flag;
  }
}';
export awkProg;
xargs -P "$(nproc 2>/dev/null || echo 2)" -I{} sh -c '
  docker logs --since "$4" -- "$1" 2>&1 | grep -iE -e "$pat" |
    awk -v limit="$3" -v out="$2/$1.out" -v flag="$2/$1.cut" "$awkProg"
' _ {} "$d" "$limit" ${since} < "$d/names";
# Reserve room for headings and the names of every affected container.
reserve=$(wc -c < "$d/names");
remainingBytes=$((budget - reserve * 3 - 200)); [ "$remainingBytes" -ge 0 ] || remainingBytes=0;
remaining=$limit; : > "$d/omitted"; : > "$d/shortened";
while read -r name; do
  [ -s "$d/$name.out" ] || continue;
  if [ "$remaining" -le 0 ] || [ "$remainingBytes" -le 0 ]; then
    printf '%s\n' "$name" >> "$d/omitted"; continue;
  fi;
  header=$(($(printf '%s' "$name" | wc -c) + 9));
  allowance=$((remainingBytes - header));
  awk -v lines="$remaining" -v bytes="$allowance" '
    NR<=lines && used+length($0)+1<=bytes { print; used+=length($0)+1 }
  ' "$d/$name.out" > "$d/$name.show";
  count=$(wc -l < "$d/$name.show"); total=$(wc -l < "$d/$name.out");
  if [ "$count" -eq 0 ]; then printf '%s\n' "$name" >> "$d/omitted"; continue; fi;
  if [ "$count" -lt "$total" ] || [ -f "$d/$name.cut" ]; then printf '%s\n' "$name" >> "$d/shortened"; fi;
  remaining=$((remaining-count)); used=$(wc -c < "$d/$name.show"); remainingBytes=$((remainingBytes-used-header));
done < "$d/names";
if [ -s "$d/omitted" ]; then printf 'Omitted containers: '; tr '\n' ' ' < "$d/omitted"; printf '\n'; fi;
if [ -s "$d/shortened" ]; then printf 'Shortened containers: '; tr '\n' ' ' < "$d/shortened"; printf '\n'; fi;
while read -r name; do
  if [ -s "$d/$name.show" ]; then printf '=== %s ===\n' "$name"; cat "$d/$name.show"; fi;
done < "$d/names"`;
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
