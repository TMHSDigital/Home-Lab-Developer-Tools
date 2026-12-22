import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { nodeParam } from "../utils/node-param.js";
import { backupRepo } from "../utils/config.js";
import { resticCommand, resticErrorResponse } from "../utils/restic.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { joinCommands, sh, type ShellCommand, lineSchema } from "../utils/shell.js";

const keep = (what: string) =>
  z.number().int().min(1).max(1000).optional().describe(`Keep the newest snapshot of each of the last N ${what}`);

const inputSchema = {
  ...nodeParam,
  keepLast: z.number().int().min(1).max(1000).optional().describe("Keep the N newest snapshots"),
  keepDaily: keep("days"),
  keepWeekly: keep("weeks"),
  keepMonthly: keep("months"),
  keepYearly: keep("years"),
  tag: lineSchema().optional().describe("Only apply the policy to snapshots with this tag"),
  host: lineSchema().optional().describe("Only apply the policy to snapshots from this host"),
  prune: z
    .boolean()
    .optional()
    .default(true)
    .describe("Also prune, freeing the space of the forgotten snapshots (default true)"),
  dryRun: z
    .boolean()
    .optional()
    .default(false)
    .describe("Run restic forget --dry-run to list what the policy would remove; read-only, runs without confirm"),
  ...confirmParam,
};

type Args = {
  keepLast?: number;
  keepDaily?: number;
  keepWeekly?: number;
  keepMonthly?: number;
  keepYearly?: number;
  tag?: string;
  host?: string;
  prune?: boolean;
  dryRun?: boolean;
};

const POLICY: Array<["keepLast" | "keepDaily" | "keepWeekly" | "keepMonthly" | "keepYearly", ShellCommand]> = [
  ["keepLast", sh`--keep-last`],
  ["keepDaily", sh`--keep-daily`],
  ["keepWeekly", sh`--keep-weekly`],
  ["keepMonthly", sh`--keep-monthly`],
  ["keepYearly", sh`--keep-yearly`],
];

/** `restic forget` with the policy; throws when no keep-* rule is given. */
export function buildForgetArgs(args: Args): ShellCommand {
  const rules = POLICY.flatMap(([key, flag]) => {
    const n = args[key];
    return n === undefined ? [] : [sh`${flag} ${n}`];
  });
  if (rules.length === 0) {
    throw new Error("Give at least one retention rule (keepLast, keepDaily, keepWeekly, keepMonthly or keepYearly).");
  }
  const parts = [sh`forget`, ...rules];
  if (args.tag) parts.push(sh`--tag ${args.tag}`);
  if (args.host) parts.push(sh`--host ${args.host}`);
  if (args.dryRun) parts.push(sh`--dry-run`);
  else if (args.prune !== false) parts.push(sh`--prune`);
  return joinCommands([...parts, sh`2>&1`], " ");
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_backupForget",
    {
      description:
        "Apply a restic retention policy (keep last/daily/weekly/monthly/yearly) and prune the forgotten data. " +
        "dryRun=true lists what would be removed without changing anything; otherwise requires confirm=true",
      inputSchema,
      annotations: destructive(true),
    },
    async (args) => {
      if (!args.dryRun && !args.confirm) {
        return confirmCancelled("Backup forget", {
          node: args.node,
          commands: () => [resticCommand(buildForgetArgs(args), args.node)],
          note: "Call again with dryRun: true to see which snapshots the policy would remove.",
        });
      }
      let repo = "";
      try {
        repo = backupRepo(args.node);
        const output = await execSSH(resticCommand(buildForgetArgs(args), args.node), args.node, {
          timeoutMs: TIMEOUTS.backup,
        });
        return { content: [{ type: "text" as const, text: output || "restic forget finished with no output." }] };
      } catch (error) {
        return resticErrorResponse(error, repo);
      }
    },
  );
}
