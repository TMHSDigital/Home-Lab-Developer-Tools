import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { CommandFailedError } from "../utils/errors.js";
import { SERVICES, servicePort, npmGet } from "../utils/service-http.js";
import { fanOut, nodeOrAllParam } from "../utils/fan-out.js";
import { READ_ONLY } from "../utils/annotations.js";
import { completeJson } from "../utils/json-output.js";
import { certVerdict, parseCertbot, parseNpmCerts, warnDaysParam, type CertExpiry } from "../utils/cert-verdict.js";
import { sh } from "../utils/shell.js";

const inputSchema = { ...nodeOrAllParam, ...warnDaysParam };

const CERTBOT_MISSING = "__CERTBOT_NOT_INSTALLED__";

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_certList",
    {
      description: "List all managed SSL certificates from certbot and Nginx Proxy Manager. The first lines are an EXPIRED/EXPIRING/OK verdict per certificate, soonest first",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (input) =>
      fanOut(input.node, async (node) => {
        const args = { ...input, node };
        const sections: string[] = [];
        const expiries: CertExpiry[] = [];

        try {
          // One round trip: check for certbot and list certificates together.
          const certbotOutput = await execSSH(
            sh`if command -v certbot >/dev/null 2>&1; then sudo certbot certificates 2>&1; else echo ${CERTBOT_MISSING}; fi`,
            args.node,
          );

          if (certbotOutput.trim() === CERTBOT_MISSING) {
            sections.push("=== Certbot ===\nNot installed. Skipping.");
          } else {
            expiries.push(...parseCertbot(certbotOutput));
            sections.push("=== Certbot Certificates ===\n" + certbotOutput);
          }
        } catch (error) {
          if (!(error instanceof CommandFailedError)) {
            // Unknown node, unreachable host, or auth failure: report the cause.
            return errorResponse(error);
          }
          sections.push(`=== Certbot ===\nFailed to query certbot certificates: ${error.message}`);
        }

        try {
          const npmPort = servicePort(SERVICES.npm, args.node);
          const certsOutput = completeJson(await npmGet("/nginx/certificates", npmPort, args.node));
          expiries.push(...parseNpmCerts(certsOutput));
          sections.push("\n=== Nginx Proxy Manager Certificates ===\n" + certsOutput);
        } catch (error) {
          const reason =
            error instanceof SyntaxError
              ? "unexpected response from the NPM API"
              : error instanceof Error
                ? error.message
                : String(error);
          sections.push(
            "\n=== Nginx Proxy Manager ===\nCould not query NPM certificates " +
              `(${reason}). Check HOMELAB_NPM_PORT and credentials.`,
          );
        }

        const verdict = certVerdict(expiries, args.warnDays ?? 21);
        const text = (verdict ? `${verdict}\n\n` : "") + sections.join("\n");
        return { content: [{ type: "text" as const, text }] };
      }),
  );
}
