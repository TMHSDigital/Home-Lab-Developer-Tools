import { joinCommands, sh, type ShellCommand } from "./shell.js";

/**
 * Build one remote script that prints several labelled sections, each run
 * independently: a section that exits non-zero prints whatever it wrote
 * plus "(failed with exit status N)" and the following sections still run.
 * Joining sections with `&&` instead would stop at the first failing probe
 * (no default route, a stale mount) and turn the whole tool into an error.
 */
export type Section = [label: string, command: ShellCommand];

export function sectionScript(sections: Section[]): ShellCommand {
  const parts = sections.map(
    ([label, cmd]) =>
      sh`printf '%s\\n' ${`=== ${label} ===`}; out=$( { ${cmd}; } 2>&1 ); rc=$?; if [ -n "$out" ]; then printf '%s\\n' "$out"; fi; if [ "$rc" -ne 0 ]; then echo "(failed with exit status $rc)"; fi; echo`,
  );
  return joinCommands([...parts, sh`true`], "; ");
}

/** CPU temperature in degrees C, or N/A on nodes without a thermal zone. */
export const CPU_TEMP_COMMAND =
  sh`if [ -r /sys/class/thermal/thermal_zone0/temp ]; then awk '{printf "%.1f C\\n", $1/1000}' /sys/class/thermal/thermal_zone0/temp; else echo 'N/A'; fi`;

/** Status sections every node reports; piStatus adds the Pi-only vcgencmd ones. */
export const BASE_STATUS_SECTIONS: Section[] = [
  ["Uptime", sh`uptime`],
  ["CPU Temperature", CPU_TEMP_COMMAND],
  ["Memory", sh`free -h | head -2`],
  ["Disk", sh`df -h / | tail -1`],
];
