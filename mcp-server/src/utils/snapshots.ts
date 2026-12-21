import { z } from "zod";

const snapshotSchema = z.object({
  short_id: z.string().optional(),
  id: z.string().optional(),
  time: z.string(),
  hostname: z.string().optional(),
  paths: z.array(z.string()).optional(),
  tags: z.array(z.string()).nullish(),
});

/** Newest `count` snapshots as one compact JSON object per line. */
export function summarizeSnapshots(json: string, count: number): string {
  const snapshots = z.array(snapshotSchema).parse(JSON.parse(json) ?? []);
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
    snapshots.length > newest.length
      ? `Showing the newest ${newest.length} of ${snapshots.length} snapshots. Raise count or add filters to see more.`
      : `${snapshots.length} snapshot${snapshots.length === 1 ? "" : "s"}, newest first.`;
  return [header, ...lines].join("\n");
}
