/**
 * Keeps configured credentials out of everything the server returns or logs.
 * Commands do not carry them (see curlRequest and resticCommand), but a
 * service or a node can still echo one, so every tool result passes redact().
 */
const MASK = "****";

/** HOMELAB_* settings whose value is a credential; *_FILE settings are paths. */
const SECRET_KEY_RE = /^HOMELAB_[A-Z0-9_]*(?:PASSWORD|PASSPHRASE|TOKEN|SECRET|CREDENTIAL|API_?KEY)/;
const PATH_KEY_RE = /_(?:FILE|PATH)$/;
const URL_PASSWORD_RE = /:\/\/[^:/\s]*:([^/\s]+)@/;

/** Well-known defaults are not secret, and hiding these words would garble normal output. */
const PUBLIC_DEFAULTS = new Set(["admin", "changeme", "password"]);

/** Shorter values match too much text by chance to be hidden at all. */
const MIN_LENGTH = 3;
/** Shorter values are hidden only where they stand as a whole word. */
const ANYWHERE_LENGTH = 6;

type Settings = Record<string, unknown>;

function nodeSettings(): Settings[] {
  try {
    const nodes = JSON.parse(process.env.HOMELAB_NODES || "{}") as Record<string, { env?: Settings } | null>;
    return Object.values(nodes).flatMap((n) => (n && typeof n.env === "object" && n.env ? [n.env] : []));
  } catch {
    return [];
  }
}

/** The credentials in the environment and in every node's env overrides. */
function configuredSecrets(): string[] {
  const found = new Set<string>();
  for (const settings of [process.env as Settings, ...nodeSettings()]) {
    for (const [key, raw] of Object.entries(settings)) {
      if (!key.startsWith("HOMELAB_") || (typeof raw !== "string" && typeof raw !== "number")) continue;
      const value = String(raw);
      if (SECRET_KEY_RE.test(key) && !PATH_KEY_RE.test(key)) found.add(value);
      const inUrl = urlPassword(value);
      if (inUrl) {
        found.add(inUrl);
        found.add(decode(inUrl));
      }
    }
  }
  return [...found].filter((v) => v.length >= MIN_LENGTH && !PUBLIC_DEFAULTS.has(v));
}

/** The password inside a URL such as rest:https://user:password@host/. */
export function urlPassword(value: string): string | undefined {
  return URL_PASSWORD_RE.exec(value)?.[1];
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The base64 text shared by every string that contains `value` after `offset` other bytes (mod 3). */
function base64Core(value: string, offset: number): string {
  const encoded = Buffer.concat([Buffer.alloc(offset), Buffer.from(value)]).toString("base64");
  const whole = Math.floor(((offset + Buffer.byteLength(value)) * 8) / 6);
  return encoded.slice(offset ? offset + 1 : 0, whole);
}

/** The value as it appears in JSON, shell words, curl config, URLs, basic auth and hex dumps. */
function encodings(value: string): string[] {
  const forms = new Set<string>([value]);
  const json = JSON.stringify(value).slice(1, -1);
  const ascii = json.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  for (const f of [json, ascii]) forms.add(f).add(f.replaceAll("/", "\\/"));
  for (const f of [...forms]) forms.add(f.replaceAll("'", "'\\''"));
  const url = wellFormed(value) ? encodeURIComponent(value) : value;
  const strict = url.replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  for (const f of [url, strict]) {
    for (const g of [f, f.replaceAll("%20", "+")]) forms.add(g).add(g.replace(/%../g, (m) => m.toLowerCase()));
  }
  if (value.length >= ANYWHERE_LENGTH) {
    for (const offset of [0, 1, 2]) {
      const b64 = base64Core(value, offset);
      forms.add(b64).add(b64.replaceAll("+", "-").replaceAll("/", "_"));
    }
    const hex = Buffer.from(value).toString("hex");
    forms.add(hex).add(hex.toUpperCase());
  }
  return [...forms];
}

function wellFormed(value: string): boolean {
  return !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value);
}

let cached: { key: string; pattern: RegExp | null } | undefined;

function secretPattern(): RegExp | null {
  const secrets = configuredSecrets();
  const key = secrets.join("\0");
  if (cached?.key !== key) {
    const alternatives = secrets
      .flatMap((s) => encodings(s).map((form) => ({ form, whole: s.length < ANYWHERE_LENGTH })))
      // Longest first, so a value inside a longer one does not leave the rest visible.
      .sort((a, b) => b.form.length - a.form.length)
      .map(({ form, whole }) => {
        const literal = form.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
        return whole ? `(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])` : literal;
      });
    cached = { key, pattern: alternatives.length ? new RegExp(alternatives.join("|"), "gu") : null };
  }
  return cached.pattern;
}

/** Hide configured credentials, and text shaped like one, in any encoding a command or reply may use. */
export function redact(text: string): string {
  const pattern = secretPattern();
  const hidden = pattern ? text.replace(pattern, MASK) : text;
  return hidden
    .replace(/(Authorization:\s*(?:Bearer|Basic)\s+)(?!\*{4})[^'"\s\\]+/gi, `$1${MASK}`)
    .replace(/(:\/\/[^:/\s@]*:)[^/\s]+@/g, `$1${MASK}@`);
}

