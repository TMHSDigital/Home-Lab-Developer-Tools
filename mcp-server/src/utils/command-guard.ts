import { UnsafeCommandError } from "./errors.js";

/** Commands execSSH refuses to run unless HOMELAB_ALLOW_DANGEROUS_COMMANDS=true. */
const DANGEROUS_PATTERNS: Array<[RegExp, string]> = [
  [/\brm\s+-[a-z]*r[a-z]*f?[a-z]*\s+(--no-preserve-root\s+)?\/(\s|\*|$)/i, "rm -rf /"],
  [/\bmkfs(\.\w+)?\s+\/dev\//i, "mkfs on block device"],
  [/\bdd\b[^|;&]*\bof=\/dev\//i, "dd to block device"],
  [/:\(\)\s*\{\s*:\|:&\s*\};:/, "fork bomb"],
  [/\bchmod\s+-R\s+777\s+\//, "chmod -R 777 /"],
  [/\b(curl|wget)\b[^|]*\|\s*(sudo\s+)?(sh|bash)\b/i, "curl|sh pipe"],
  // Power-off only in command position (start, after ; & | ( ` $( or a
  // newline, optionally behind sudo/exec/a bin path), or as a systemctl verb,
  // so the words inside quoted tool arguments ("NAS will halt",
  // systemd-poweroff.service) are not refused.
  [
    /(?:^|[;&|(`\n]|\$\()\s*(?:sudo\s+(?:-\S+\s+)*)?(?:exec\s+)?(?:\/usr)?(?:\/s?bin\/)?(?:shutdown\s+(?:-\S+\s+)*-[a-z]*[hP]|halt|poweroff)\b/i,
    "host power off",
  ],
  [/\bsystemctl\s+(?:-\S+\s+)*(?:poweroff|halt)\b/i, "host power off"],
];

export function assertCommandSafe(command: string): void {
  if (process.env.HOMELAB_ALLOW_DANGEROUS_COMMANDS === "true") return;
  for (const [re, label] of DANGEROUS_PATTERNS) {
    if (re.test(command)) throw new UnsafeCommandError(command, label);
  }
}
