import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH } from "../utils/ssh-api.js";
import { completeJson } from "../utils/json-output.js";
import { nodeParam } from "../utils/node-param.js";
import { SERVICES, servicePort, grafanaAuth, curlErrorResponse } from "../utils/service-http.js";
import { READ_ONLY } from "../utils/annotations.js";
import { sh } from "../utils/shell.js";

const SERVICE = SERVICES.grafana;

const inputSchema = {
  ...nodeParam,
  dashboard: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,40}$/, "A dashboard UID has up to 40 letters, digits, '-' and '_'")
    .describe("Dashboard UID to export"),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_grafanaSnapshot",
    {
      description: "Export a Grafana dashboard configuration by UID",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      let port = SERVICE.defaultPort;
      try {
        port = servicePort(SERVICE, args.node);
        const auth = grafanaAuth(args.node);
        const output = await execSSH(
          sh`curl -sf ${auth} ${`http://localhost:${port}/api/dashboards/uid/${args.dashboard}`}`,
          args.node,
        );

        return { content: [{ type: "text" as const, text: completeJson(output) }] };
      } catch (error) {
        return curlErrorResponse(error, SERVICE, port, {
          httpError:
            `${SERVICE.name} returned an HTTP error. ${SERVICE.authHint} ` +
            `Also verify the dashboard UID "${args.dashboard}" exists, and that port ${port} is Grafana ` +
            `(AdGuard Home also defaults to 3000; set HOMELAB_GRAFANA_PORT if needed).`,
        });
      }
    },
  );
}
