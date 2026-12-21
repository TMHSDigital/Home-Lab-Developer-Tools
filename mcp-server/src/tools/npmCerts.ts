import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { completeJson } from "../utils/json-output.js";
import { nodeParam } from "../utils/node-param.js";
import { SERVICES, servicePort, npmGet, curlErrorResponse } from "../utils/service-http.js";
import { READ_ONLY } from "../utils/annotations.js";
import { certVerdict, parseNpmCerts, warnDaysParam } from "../utils/cert-verdict.js";

const SERVICE = SERVICES.npm;

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_npmCerts",
    {
      description: "List SSL certificates managed by Nginx Proxy Manager with expiry dates, led by an EXPIRED/EXPIRING/OK verdict per certificate",
      inputSchema: { ...nodeParam, ...warnDaysParam },
      annotations: READ_ONLY,
    },
    async (args) => {
      let port = SERVICE.defaultPort;
      try {
        port = servicePort(SERVICE, args.node);
        const output = await npmGet("/nginx/certificates", port, args.node);

        const json = completeJson(output);
        const verdict = certVerdict(parseNpmCerts(json), args.warnDays ?? 21);
        return { content: [{ type: "text" as const, text: verdict ? `${verdict}\n\n${json}` : json }] };
      } catch (error) {
        return curlErrorResponse(error, SERVICE, port);
      }
    },
  );
}
