import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { READ_ONLY } from "../utils/annotations.js";
import { shellQuote } from "../utils/shell.js";

const SEVERITY_ORDER = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"];

/** Trivy template printing one severity per finding, so counts stay small. */
const SEVERITY_TEMPLATE = "{{range .}}{{range .Vulnerabilities}}{{println .Severity}}{{end}}{{end}}";

/**
 * Scan every running image and print, per image, `count severity` lines
 * (or the last lines of Trivy's error), instead of a full table per image.
 */
export function summaryScanCommand(severity: string): string {
  const trivy = `trivy image --quiet --severity ${severity} --format template --template ${shellQuote(SEVERITY_TEMPLATE)}`;
  return (
    `docker ps --format '{{.Image}}' | sort -u | while read -r img; do echo "=== $img ==="; ` +
    `out=$(${trivy} "$img" 2>&1); rc=$?; ` +
    `if [ $rc -ne 0 ]; then echo "error:"; printf '%s\\n' "$out" | tail -n 3; ` +
    `else printf '%s\\n' "$out" | grep -E '^[A-Z]+$' | sort | uniq -c; fi; done`
  );
}

/** "=== img ===" blocks of "  3 HIGH" lines -> one line per image. */
export function formatScanSummary(output: string): string {
  const lines: string[] = [];
  let total = 0;
  for (const block of output.split(/^=== /m).filter((b) => b.trim())) {
    const [header, ...rest] = block.split("\n");
    const image = header.replace(/ ===$/, "");
    if (rest[0]?.trim() === "error:") {
      lines.push(`${image}: scan failed: ${rest.slice(1).join(" ").trim()}`);
      continue;
    }
    const counts = new Map<string, number>();
    for (const l of rest) {
      const m = /^\s*(\d+)\s+([A-Z]+)$/.exec(l);
      if (m) counts.set(m[2], Number(m[1]));
    }
    const parts = SEVERITY_ORDER.filter((sev) => counts.has(sev)).map((sev) => `${sev} ${counts.get(sev)}`);
    total += [...counts.values()].reduce((a, b) => a + b, 0);
    lines.push(`${image}: ${parts.length ? parts.join(", ") : "none"}`);
  }
  if (lines.length === 0) return "No running containers to scan.";
  return [
    `${lines.length} image(s), ${total} finding(s).`,
    ...lines,
    "Call again with image set for the full table of one image.",
  ].join("\n");
}

const inputSchema = {
  ...nodeParam,
  image: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/:@-]*$/, "Use an image reference like grafana/grafana:11.3.0")
    .optional()
    .describe(
      "Specific container image to scan, with the full vulnerability table. If omitted, every running image is " +
        "scanned and summarized as counts per severity (slow on a Pi)",
    ),
  severity: z
    .array(z.enum(["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"]))
    .min(1)
    .optional()
    .describe("Severities to report (default: HIGH, CRITICAL)"),
};

export function register(server: McpServer): void {
  server.registerTool(
    "homelab_containerScan",
    {
      description: "Scan container images for vulnerabilities using Trivy (default severities: HIGH, CRITICAL): one image in full, or every running image as counts per severity",
      inputSchema,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const trivyCheck = await execSSH(
          "command -v trivy >/dev/null 2>&1 && echo 'installed' || echo 'missing'",
          args.node,
        );

        if (trivyCheck.trim() === "missing") {
          return {
            content: [{
              type: "text" as const,
              text: "Trivy is not installed on the Pi. Install it with:\n\n" +
                "sudo apt install -y apt-transport-https gnupg\n" +
                "wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key | gpg --dearmor | sudo tee /usr/share/keyrings/trivy.gpg > /dev/null\n" +
                'echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" | sudo tee /etc/apt/sources.list.d/trivy.list\n' +
                "sudo apt update && sudo apt install -y trivy",
            }],
          };
        }

        const severity = [...new Set(args.severity ?? ["HIGH", "CRITICAL"])].join(",");
        // --quiet drops progress bars, which otherwise dominate the output.
        if (args.image) {
          const output = await execSSH(
            `trivy image --quiet --severity ${severity} --format table ${shellQuote(args.image)} 2>&1`,
            args.node,
            { timeoutMs: TIMEOUTS.long },
          );
          return { content: [{ type: "text" as const, text: output }] };
        }
        const output = await execSSH(summaryScanCommand(severity), args.node, { timeoutMs: TIMEOUTS.long });
        return { content: [{ type: "text" as const, text: formatScanSummary(output) }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
