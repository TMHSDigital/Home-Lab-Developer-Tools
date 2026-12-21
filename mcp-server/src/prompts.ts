import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/**
 * MCP prompts: guided workflows built from the skills, available to any MCP
 * client (not only Cursor / Claude Code plugin users).
 */

function nodeClause(node?: string): string {
  return node ? ` Pass \`node: "${node}"\` to every tool call.` : "";
}

function userMessage(text: string) {
  return { messages: [{ role: "user" as const, content: { type: "text" as const, text } }] };
}

export function morningHealthCheckText(node?: string): string {
  if (node === "all") return fleetHealthCheckText();
  return [
    `Run a morning health check of my home lab.${nodeClause(node)}`,
    "",
    "1. Call `homelab_piStatus` for temperature, throttling, memory, disk and uptime.",
    "2. Call `homelab_serviceHealth` and list any container that is unhealthy, restarting or exited.",
    "3. Call `homelab_alertList` with `state: \"active\"` for firing alerts.",
    "4. Call `homelab_backupStatus` and report its OK/STALE verdict line on the latest snapshot.",
    "5. Call `homelab_diskUsage` if any filesystem is above 80% used.",
    "",
    "Summarize in a short report: OK items in one line, then each problem with its likely cause and a suggested next step.",
    "Read-only: do not restart, upgrade or change anything.",
  ].join("\n");
}

/** Morning health check across every registered node, using `node: "all"`. */
export function fleetHealthCheckText(): string {
  return [
    "Run a morning health check of every node in my home lab.",
    "",
    '1. Call `homelab_piStatus` with `node: "all"` for temperature, throttling, memory, disk and uptime per node.',
    '2. Call `homelab_serviceHealth` with `node: "all"` and list any container that is unhealthy, restarting or exited.',
    "3. Call `homelab_alertList` with `state: \"active\"` for firing alerts.",
    '4. Call `homelab_backupStatus` with `node: "all"` and report each node\'s OK/STALE verdict line.',
    '5. Call `homelab_aptUpgradable` and `homelab_certList` with `node: "all"` for pending updates and certificates.',
    '6. Call `homelab_systemdServices` with `node: "all"` and `state: "failed"` for failed systemd units per node.',
    '7. Call `homelab_diskUsage` with that node for any node whose filesystem is above 80% used.',
    "",
    "Summarize per node: OK nodes in one line, then each problem with the node, its likely cause and a suggested next step.",
    "Nodes reported as unreachable are problems too.",
    "Read-only: do not restart, upgrade or change anything.",
  ].join("\n");
}

export function preRebootChecklistText(node?: string): string {
  return [
    `Prepare a pre-reboot checklist for the Pi.${nodeClause(node)}`,
    "",
    "1. Call `homelab_piStatus` and `homelab_serviceHealth` to record the current state.",
    "2. Call `homelab_backupStatus` and confirm its verdict line is OK (a recent snapshot exists).",
    "3. Call `homelab_kernelInfo` and read its Reboot Required and Installed Kernels sections to see whether a reboot is already pending, and `homelab_aptUpgradable` for packages still to install.",
    '4. Call `homelab_systemdServices` with `state: "failed"` for failed units that might not come back cleanly.',
    "5. Call `homelab_alertSilences` and suggest a maintenance silence (`homelab_alertSilence`) for the reboot window; do not create it unless I confirm.",
    "",
    "List the risks and the containers that will restart. Do not call `homelab_piReboot`;",
    "only reboot if I explicitly confirm afterwards (it requires `confirm: true`).",
    "After the reboot, use the `post-reboot-verify` prompt with the container list piReboot prints.",
  ].join("\n");
}

export function postRebootVerifyText(node?: string, containers?: string): string {
  const expected = (containers ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  return [
    `Verify that the Pi came back cleanly after a reboot.${nodeClause(node)}`,
    "",
    "1. Call `homelab_sshTest`. If it fails, wait about 30 seconds and try again, up to 5 times; if it still fails, stop and report that the node did not come back.",
    "2. Call `homelab_serviceHealth` and list containers that are not running or not healthy.",
    expected.length > 0
      ? `3. Compare with the containers that were running before the reboot: ${expected.join(", ")}. List any that are missing or not running (a container with \`restart: no\` will not start on its own).`
      : "3. If `homelab_piReboot` listed the containers running before the reboot, compare and list any that are missing or not running.",
    '4. Call `homelab_systemdServices` with `state: "failed"` and report failed units.',
    "6. Call `homelab_piStatus` and check the uptime (it should be a few minutes) and the decoded throttle flags.",
    "",
    "Summarize: came back OK, or each problem with a suggested next step.",
    "Read-only: do not start, restart or change anything unless I confirm.",
  ].join("\n");
}

export function investigateContainerText(service: string, node?: string): string {
  return [
    `Investigate the container "${service}".${nodeClause(node)}`,
    "",
    `1. Call \`homelab_serviceHealth\` with \`service: "${service}"\` for its status and health.`,
    `2. Call \`homelab_containerInspect\` with \`service: "${service}"\` for its exit code, OOMKilled flag, restart count, health log and limits.`,
    `3. Call \`homelab_serviceLogs\` with \`service: "${service}"\` and \`lines: 200\`.`,
    `4. Call \`homelab_logSearch\` with \`service: "${service}"\` and \`pattern: "error"\` (adjust \`since\` if needed).`,
    "5. Call `homelab_composePs` to see related containers and port mappings.",
    "5. Call `homelab_piStatus` if the logs point at memory, disk or temperature pressure.",
    "",
    "Explain the most likely root cause and propose a fix. Do not restart or recreate anything",
    "until I confirm (`homelab_serviceRestart` and `homelab_composeUp` require `confirm: true`).",
  ].join("\n");
}

const nodeArg = z.string().optional().describe("Target node name (default: primary Pi)");

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "morning-health-check",
    {
      title: "Morning health check",
      description:
        'Read-only daily check of hardware, containers, alerts, backups and disk; node: "all" checks every node',
      argsSchema: { node: nodeArg },
    },
    ({ node }) => userMessage(morningHealthCheckText(node)),
  );

  server.registerPrompt(
    "pre-reboot-checklist",
    {
      title: "Pre-reboot checklist",
      description: "Gather state, backups and pending updates before rebooting; never reboots by itself",
      argsSchema: { node: nodeArg },
    },
    ({ node }) => userMessage(preRebootChecklistText(node)),
  );

  server.registerPrompt(
    "post-reboot-verify",
    {
      title: "Post-reboot verification",
      description: "Check that a node and its containers came back after a reboot; read-only",
      argsSchema: {
        node: nodeArg,
        containers: z
          .string()
          .optional()
          .describe("Comma-separated containers that were running before the reboot (from homelab_piReboot)"),
      },
    },
    ({ node, containers }) => userMessage(postRebootVerifyText(node, containers)),
  );

  server.registerPrompt(
    "investigate-container",
    {
      title: "Investigate a failing container",
      description: "Status, logs and error search for one container, with a proposed fix",
      argsSchema: {
        service: z.string().min(1).describe("Container name"),
        node: nodeArg,
      },
    },
    ({ service, node }) => userMessage(investigateContainerText(service, node)),
  );
}
