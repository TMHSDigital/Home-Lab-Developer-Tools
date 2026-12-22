import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execSSH, TIMEOUTS } from "../utils/ssh-api.js";
import { errorResponse } from "../utils/response.js";
import { nodeParam } from "../utils/node-param.js";
import { buildComposeCommand, buildServiceCommand, buildStackCommand, SERVICE_NAME_RE } from "../utils/compose.js";
import { changesState } from "../utils/annotations.js";
import { joinCommands, sh, type ShellCommand } from "../utils/shell.js";

const inputSchema = {
  ...nodeParam,
  stacks: z
    .array(z.string())
    .optional()
    .describe("Specific compose files to pull images for (only their services). Omit for all."),
  services: z
    .array(z.string().regex(SERVICE_NAME_RE, "Use a compose service name (letters, digits, '.', '_', '-')"))
    .min(1)
    .optional()
    .describe("Specific compose services to pull (e.g. ['grafana']). Takes the place of stacks"),
};

const MARK = "__IMAGE_CHANGES__";

const SNAPSHOT = sh`docker image ls --no-trunc --format '{{.Repository}}:{{.Tag}} {{.ID}}' 2>/dev/null | grep -v '<none>'`;

/**
 * Wrap a pull command so it also reports which image tags now point at a
 * different image ID, with the OCI version label of the old and new image
 * where the image sets one. The pull's exit status is kept.
 */
export function withImageChanges(pull: ShellCommand): ShellCommand {
  return joinCommands([
    sh`ver() { [ -n "$1" ] && docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2>/dev/null; }`,
    sh`before=$(${SNAPSHOT})`,
    sh`{ ${pull}; }`,
    sh`rc=$?`,
    sh`after=$(${SNAPSHOT})`,
    sh`echo ${MARK}`,
    sh`printf '%s\\n' "$after" | while read -r ref id; do [ -n "$ref" ] || continue; old=$(printf '%s\\n' "$before" | awk -v r="$ref" '$1==r{print $2; exit}'); [ "$old" = "$id" ] && continue; echo "$ref|\${old:-none}|$id|$(ver "$old")|$(ver "$id")"; done`,
    sh`exit $rc`,
  ], "; ");
}

const shortId = (id: string) => id.replace(/^sha256:/, "").slice(0, 12);

/** Split the pull output from the change list and describe the changes. */
export function formatPullOutput(output: string): string {
  const at = output.lastIndexOf(MARK);
  if (at === -1) return output;
  const pull = output.slice(0, at).trimEnd();
  const changes = output
    .slice(at + MARK.length)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [ref, oldId, newId, oldVersion, newVersion] = line.split("|");
      const label = (version: string | undefined, id: string) =>
        version ? `${version} (${shortId(id)})` : shortId(id);
      return oldId === "none"
        ? `  ${ref}: new image ${label(newVersion, newId)}`
        : `  ${ref}: ${label(oldVersion, oldId)} -> ${label(newVersion, newId)}`;
    });
  const summary = changes.length
    ? `Image changes:\n${changes.join("\n")}\nRun homelab_composeUp for the affected services to use them.`
    : "No image changed. Nothing needs recreating.";
  return pull ? `${pull}\n\n${summary}` : summary;
}

export function pullCommand(args: { stacks?: string[]; services?: string[]; node?: string }): ShellCommand {
  if (args.services && args.services.length > 0) {
    if (args.stacks && args.stacks.length > 0) throw new Error("Give stacks or services, not both.");
    return buildServiceCommand([sh`pull $services 2>&1`], args.services, args.node);
  }
  return args.stacks && args.stacks.length > 0
    ? buildStackCommand([sh`pull $services 2>&1`], args.stacks, args.node)
    : buildComposeCommand(sh`pull 2>&1`, args.node);
}

// Intentionally ungated: pull only downloads images, does not change running state.
export function register(server: McpServer): void {
  server.registerTool(
    "homelab_composePull",
    {
      description:
        "Pull the latest Docker images for compose stacks or single services, and report which images changed " +
        "(old and new version label or image ID)",
      inputSchema,
      annotations: changesState(true),
    },
    async (args) => {
      try {
        const output = await execSSH(withImageChanges(pullCommand(args)), args.node, { timeoutMs: TIMEOUTS.long });
        return { content: [{ type: "text" as const, text: formatPullOutput(output) }] };
      } catch (error) {
        return errorResponse(error);
      }
    },
  );
}
