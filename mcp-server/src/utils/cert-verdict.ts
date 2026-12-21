import { z } from "zod";

/** One certificate's expiry, from any source. */
export interface CertExpiry {
  domains: string;
  expires: Date;
  source: string;
}

export const DEFAULT_WARN_DAYS = 21;

/** `warnDays` parameter shared by the certificate tools. */
export const warnDaysParam = {
  warnDays: z
    .number()
    .int()
    .min(1)
    .max(365)
    .optional()
    .default(DEFAULT_WARN_DAYS)
    .describe("Mark certificates expiring within this many days as EXPIRING (default 21)"),
};

const DAY_MS = 86_400_000;

/** Parse "YYYY-MM-DD HH:mm:ss[+zz:zz]" (certbot, NPM); no zone means UTC. */
function parseTimestamp(value: string): Date | null {
  let iso = value.trim().replace(" ", "T");
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(iso)) iso += "Z";
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t) : null;
}

/** `Domains:` and `Expiry Date:` pairs from `certbot certificates`. */
export function parseCertbot(text: string): CertExpiry[] {
  const out: CertExpiry[] = [];
  let domains = "";
  for (const line of text.split("\n")) {
    const d = line.match(/^\s*Domains:\s*(.+)$/);
    if (d) domains = d[1].trim();
    const e = line.match(/^\s*Expiry Date:\s*(\S+ \S+)/);
    if (e) {
      const expires = parseTimestamp(e[1]);
      if (expires) out.push({ domains: domains || "(unknown)", expires, source: "certbot" });
    }
  }
  return out;
}

const npmCertSchema = z.array(
  z.object({
    nice_name: z.string().nullish(),
    domain_names: z.array(z.string()).nullish(),
    expires_on: z.string().nullish(),
  }).passthrough(),
);

/** `expires_on` of each certificate in NPM's /nginx/certificates JSON. */
export function parseNpmCerts(json: string): CertExpiry[] {
  let parsed: z.infer<typeof npmCertSchema>;
  try {
    parsed = npmCertSchema.parse(JSON.parse(json));
  } catch {
    return [];
  }
  return parsed.flatMap((c) => {
    const expires = c.expires_on ? parseTimestamp(c.expires_on) : null;
    if (!expires) return [];
    const domains = c.domain_names?.length ? c.domain_names.join(" ") : (c.nice_name ?? "(unknown)");
    return [{ domains, expires, source: "NPM" }];
  });
}

/** `notAfter=` from `openssl x509 -dates`. */
export function parseNotAfter(text: string, domains: string): CertExpiry[] {
  const m = text.match(/^notAfter=(.+)$/m);
  if (!m) return [];
  const t = Date.parse(m[1].trim());
  return Number.isFinite(t) ? [{ domains, expires: new Date(t), source: "openssl" }] : [];
}

/**
 * A summary line, then one line per certificate sorted by expiry:
 * `EXPIRED|EXPIRING|OK  <domains>  <n>d left (<date>, <source>)`.
 * Empty when there is nothing to judge.
 */
export function certVerdict(certs: CertExpiry[], warnDays: number, now: Date = new Date()): string {
  if (certs.length === 0) return "";
  const rows = [...certs]
    .sort((a, b) => a.expires.getTime() - b.expires.getTime())
    .map((c) => {
      const days = Math.floor((c.expires.getTime() - now.getTime()) / DAY_MS);
      const status = c.expires.getTime() <= now.getTime() ? "EXPIRED" : days < warnDays ? "EXPIRING" : "OK";
      const left = status === "EXPIRED" ? `expired ${Math.max(0, -days)}d ago` : `${days}d left`;
      return { status, line: `${status}  ${c.domains}  ${left} (${c.expires.toISOString().slice(0, 10)}, ${c.source})` };
    });
  const expiring = rows.filter((r) => r.status === "EXPIRING").length;
  const expired = rows.filter((r) => r.status === "EXPIRED").length;
  return [`${expiring} EXPIRING, ${expired} EXPIRED of ${rows.length} (warn within ${warnDays}d)`, ...rows.map((r) => r.line)].join("\n");
}
