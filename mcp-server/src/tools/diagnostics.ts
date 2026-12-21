import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sectionScript, type Section } from "../utils/section-script.js";

const inputSchema = { ...nodeParam };

/** Sections collected in a single SSH round trip. Commands are constants. */
const SECTIONS: Section[] = [
  ["OS", "head -5 /etc/os-release"],
  ["Kernel", "uname -a"],
  ["Docker", "docker --version"],
  ["Containers", "docker ps --format 'table {{.Names}}\\t{{.Status}}'"],
  ["Memory", "free -h"],
  ["Disk", "df -h /"],
  ["Uptime", "uptime"],
  ["Node.js", "node --version 2>/dev/null || echo 'not installed'"],
  ["Network", "ip -brief addr 2>/dev/null || ifconfig 2>/dev/null || echo 'N/A'"],
];

/**
 * One remote script that prints every section, like the other status tools:
 * a failing section prints its output plus "(failed with exit status N)"
 * without aborting the rest.
 */
export function buildDiagnosticsScript(): string {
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
