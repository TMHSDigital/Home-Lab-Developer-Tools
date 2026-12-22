import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sectionScript, type Section } from "../utils/section-script.js";
import { sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = { ...nodeParam };

/** Sections collected in a single SSH round trip. Commands are constants. */
const SECTIONS: Section[] = [
  ["OS", sh`head -5 /etc/os-release`],
  ["Kernel", sh`uname -a`],
  ["Docker", sh`docker --version`],
  ["Containers", sh`docker ps --format 'table {{.Names}}\\t{{.Status}}'`],
  ["Memory", sh`free -h`],
  ["Disk", sh`df -h /`],
  ["Uptime", sh`uptime`],
  ["Node.js", sh`node --version 2>/dev/null || echo 'not installed'`],
  ["Network", sh`ip -brief addr 2>/dev/null || ifconfig 2>/dev/null || echo 'N/A'`],
];

/**
 * One remote script that prints every section, like the other status tools:
 * a failing section prints its output plus "(failed with exit status N)"
 * without aborting the rest.
 */
export function buildDiagnosticsScript(): ShellCommand {
  return sectionScript(SECTIONS);
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_diagnostics",
    {
      description: "Collect debug info bundle: OS, kernel, Docker, memory, disk, network",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        // One connection for all sections. If the node is unknown,
        // unreachable, or rejects auth, the real error is returned.
        const output = await execSSH(buildDiagnosticsScript(), args.node);
        return {
          content: [{ type: "text" as const, text: output }],
        };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
