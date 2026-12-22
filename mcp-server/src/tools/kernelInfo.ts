import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { fanOut, nodeOrAllParam } from "../utils/fan-out.js";
import { sectionScript } from "../utils/section-script.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sh } from "../utils/shell.js";

const inputSchema = { ...nodeOrAllParam };

/**
 * Whether a reboot is pending: the flag file Debian's kernel and
 * unattended-upgrades hooks write, plus every installed kernel's module
 * directory next to the running release, so a newer kernel of the same
 * flavor shows up even where nothing wrote the flag.
 */
export const REBOOT_REQUIRED_COMMAND =
  sh`if [ -f /var/run/reboot-required ]; then echo 'YES: /var/run/reboot-required is present'; cat /var/run/reboot-required.pkgs 2>/dev/null; else echo 'no: /var/run/reboot-required is absent'; fi`;

export const INSTALLED_KERNELS_COMMAND =
  sh`echo "running: $(uname -r)"; ls -1 /lib/modules 2>/dev/null || echo "(no /lib/modules on this host, e.g. a container)"`;

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_kernelInfo",
    {
      description: "Show kernel version, whether a reboot is required, installed kernels, boot parameters, and loaded modules",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (input) =>
      fanOut(input.node, async (node) => {
        const args = { ...input, node };
        try {
          const cmd = sectionScript([
            ["Kernel", sh`uname -a`],
            ["Reboot Required", REBOOT_REQUIRED_COMMAND],
            ["Installed Kernels", INSTALLED_KERNELS_COMMAND],
            ["Boot Parameters", sh`cat /proc/cmdline`],
            ["Loaded Modules (top 30)", sh`lsmod | head -31`],
          ]);
          const output = await execSSH(cmd, args.node);
          return { content: [{ type: "text" as const, text: output }] };
        } catch (error) {
          return errorResponse(error);
        }
      }),
  );
}
