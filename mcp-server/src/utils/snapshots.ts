import { z } from "zod";
import { sh, type ShellCommand } from "./shell.js";

const snapshotSchema = z.object({
  short_id: z.string().optional(),
  id: z.string().optional(),
  time: z.string(),
  hostname: z.string().optional(),
  paths: z.array(z.string()).optional(),
  tags: z.array(z.string()).nullish(),
});

/** What the node-side reducer prints: the total and the newest snapshots. */
const reducedSchema = z.object({ total: z.number().int(), snapshots: z.array(snapshotSchema) });

/**
 * Python run on the node between `restic snapshots --json` and SSH: it
 * sorts newest first and keeps only `count` snapshots with the fields the
 * summary uses, so the transfer is bounded by count, not by the size of the
 * repository. Without python3 the full JSON is passed through unchanged.
 */
export function snapshotReducer(count: number): ShellCommand {
  const n = Math.max(1, Math.floor(count));
  const py =
    'import json,sys; s=json.load(sys.stdin) or []; s.sort(key=lambda x: x.get("time",""), reverse=True); ' +
    'keys=("short_id","id","time","hostname","paths","tags"); ' +
    `print(json.dumps({"total": len(s), "snapshots": [{k: x.get(k) for k in keys if k in x} for x in s[:${n}]]}))`;
  return sh`if command -v python3 >/dev/null 2>&1; then python3 -c ${py}; else cat; fi`;
}

/**
 * Run a restic snapshots command and pipe its JSON through snapshotReducer,
 * keeping restic's exit status (a plain pipe would report the filter's).
 */
export function boundedSnapshotsCommand(resticSnapshots: ShellCommand, count: number): ShellCommand {
  return sh`snaps=$(${resticSnapshots}); rc=$?; if [ "$rc" -ne 0 ]; then printf '%s\\n' "$snaps"; exit "$rc"; fi; printf '%s' "$snaps" | { ${snapshotReducer(count)}; }`;
}

/** Newest `count` snapshots as one compact JSON object per line. */
export function summarizeSnapshots(json: string, count: number): string {
  const parsed = JSON.parse(json) ?? [];
  const reduced = reducedSchema.safeParse(parsed);
  const snapshots = reduced.success ? reduced.data.snapshots : z.array(snapshotSchema).parse(parsed);
  const total = reduced.success ? reduced.data.total : snapshots.length;
  const newest = [...snapshots].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, count);
  const lines = newest.map((s) =>
    JSON.stringify({
      id: s.short_id ?? s.id?.slice(0, 8),
      time: s.time,
      host: s.hostname,
      paths: s.paths ?? [],
      tags: s.tags ?? [],
    }),
  );
  const header =
    total > newest.length
      ? `Showing the newest ${newest.length} of ${total} snapshots. Raise count or add filters to see more.`
      : `${total} snapshot${total === 1 ? "" : "s"}, newest first.`;
  return [header, ...lines].join("\n");
}
