import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { fanOut, nodeOrAllParam } from "../utils/fan-out.js";
import { CommandFailedError } from "../utils/errors.js";
import { READ_ONLY } from "../utils/annotations.js";
import { NOTHING, sh, type ShellCommand, UNIT_RE, UNIT_RE_MESSAGE } from "../utils/shell.js";

const inputSchema = {
  ...nodeOrAllParam,
  unit: z
    .string()
    .regex(UNIT_RE, UNIT_RE_MESSAGE)
    .optional()
    .describe("Specific unit name to get status for (e.g. docker.service, restic-backup.timer)"),
  type: z
    .enum(["service", "timer", "socket", "mount"])
    .optional()
    .describe("Filter by unit type when listing. Defaults to 'service'. 'timer' lists schedules with their next and last run"),
  state: z
    .enum(["failed", "running", "all"])
    .optional()
    .describe("When listing: only failed or running units, or all loaded units including inactive ones. Defaults to the loaded, active units"),
};

type Args = { unit?: string; type?: "service" | "timer" | "socket" | "mount"; state?: "failed" | "running" | "all" };

/** The systemctl command for one call. Timers use list-timers for NEXT/LAST. */
export function buildSystemdCommand(args: Args): ShellCommand {
  if (args.unit) return sh`systemctl status --no-pager -- ${args.unit} 2>&1`;
  const state = args.state === "all" ? sh` --all` : args.state ? sh` --state=${args.state}` : NOTHING;
  if (args.type === "timer") {
    // list-timers shows active timers by default; --all adds inactive ones.
    return sh`systemctl list-timers${args.state ? state : sh` --all`} --no-pager 2>&1`;
  }
  return sh`systemctl list-units --type=${args.type || "service"}${state} --no-pager 2>&1`;
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_systemdServices",
    {
      description:
        'List systemd units (optionally only failed or running ones), list timer schedules, or get the status of one unit. node: "all" lists every node',
      inputSchema,
      annotations: READ_ONLY,
    },
    async (input) =>
      fanOut(input.node, async (node) => {
        try {
          const output = await execSSH(buildSystemdCommand(input), node);
          return { content: [{ type: "text" as const, text: output }] };
        } catch (error) {
          // systemctl status exits 3 for an inactive unit; its output is still
          // a valid status read. Other failures must remain errors.
          if (input.unit && error instanceof CommandFailedError && error.exitCode === 3) {
            return { content: [{ type: "text" as const, text: error.message }] };
          }
          return errorResponse(error);
        }
      }),
  );
}
