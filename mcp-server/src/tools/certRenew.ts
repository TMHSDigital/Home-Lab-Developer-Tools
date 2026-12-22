import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { confirmParam, confirmCancelled } from "../utils/confirm-param.js";
import { destructive } from "../utils/annotations.js";
import { NOTHING, optionalText, sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  domain: optionalText(z.string().regex(/^[^/\u0000-\u001f\u007f-][^/\u0000-\u001f\u007f]{0,254}$/, "Use a certificate name from homelab_certList"))
    .describe("Specific certificate name to renew. Renews all eligible certificates if omitted"),
  force: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "With domain: reissue even if the certificate is not due. Let's Encrypt allows only 5 duplicate " +
        "certificates per week, so use it only when the current certificate is broken.",
    ),
  ...confirmParam,
};

function renewCommand(domain?: string, force = false): ShellCommand {
  if (!domain) return sh`sudo certbot renew 2>&1`;
  return sh`sudo certbot renew --cert-name=${domain}${force ? sh` --force-renewal` : NOTHING} 2>&1`;
}

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_certRenew",
    {
      description: "Trigger Let's Encrypt certificate renewal via certbot",
      inputSchema,
      annotations: destructive(false),
    },
    async (args) => {
      if (!args.confirm) {
        return confirmCancelled("Renewal", {
          node: args.node,
          commands: () => [renewCommand(args.domain, args.force)],
          note: "It first checks that certbot is installed.",
        });
      }

      try {
        const certbotCheck = await execSSH(
          sh`command -v certbot >/dev/null 2>&1 && echo 'installed' || echo 'missing'`,
          args.node,
        );

        if (certbotCheck.trim() === "missing") {
          return {
            content: [{
              type: "text" as const,
              text: "certbot is not installed on the Pi. Install it with:\n\n" +
                "sudo apt install -y certbot\n\n" +
                "If using Nginx Proxy Manager, certificates are managed through NPM's UI instead.",
            }],
          };
        }

        const output = await execSSH(renewCommand(args.domain, args.force), args.node, { timeoutMs: TIMEOUTS.medium });
        return { content: [{ type: "text" as const, text: output }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
