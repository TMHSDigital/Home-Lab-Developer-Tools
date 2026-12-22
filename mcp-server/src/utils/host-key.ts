import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { SSHHostKeyError } from "./errors.js";

/**
 * Checks that the machine answering is the node it claims to be, before any
 * login. A node's key is trusted when it matches its pin (HOMELAB_PI_HOST_KEY,
 * or "hostKey" in HOMELAB_NODES) or, without a pin, an entry in known_hosts.
 * Everything else is refused; no key is ever accepted or saved here.
 */
export interface HostKeyTarget {
  host: string;
  port: number;
  username: string;
  /** Pinned key or fingerprint(s); empty when known_hosts decides. */
  pin: string;
  /** The setting the pin comes from, for messages. */
  pinSetting: string;
  /** HOMELAB_KNOWN_HOSTS; empty for the standard OpenSSH files. */
  knownHosts: string;
}

export interface HostKeyCheck {
  /** Key algorithms to ask for, those of already known keys first. */
  algorithms: string[];
  /** Throws an SSHHostKeyError unless `key` (the raw public key) is trusted. */
  verify(key: Buffer): void;
}

const ALGORITHMS = [
  "ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521",
  "rsa-sha2-512", "rsa-sha2-256", "ssh-rsa",
];
const PUBLIC_KEY_RE = /(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521))\s+([A-Za-z0-9+/]+={0,2})(?=\s|$)/;
const FINGERPRINT_RE = /(?:^|\s)SHA256:([A-Za-z0-9+/]{43})=?(?=\s|$)/;

interface KnownKey {
  revoked: boolean;
  blob: Buffer;
  names: string;
}

export function fingerprint(key: Buffer): string {
  return `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`;
}

/** The algorithm name every SSH public key starts with. */
function keyType(key: Buffer): string {
  const length = key.length >= 4 ? key.readUInt32BE(0) : 0;
  const type = key.toString("latin1", 4, 4 + length);
  return /^[a-z0-9@.-]{1,64}$/.test(type) ? type : "unknown type";
}

function parsePublicKey(text: string): Buffer | undefined {
  const match = PUBLIC_KEY_RE.exec(text);
  if (!match) return undefined;
  const blob = Buffer.from(match[2], "base64");
  return keyType(blob) === match[1] ? blob : undefined;
}

/** Pins as fingerprints, separated by commas or line breaks. */
function parsePins(target: HostKeyTarget): { fingerprints: string[]; types: string[] } {
  const fingerprints: string[] = [];
  const types: string[] = [];
  for (const entry of target.pin.split(/[,\r\n]+/).map((e) => e.trim()).filter(Boolean)) {
    const blob = parsePublicKey(entry);
    const print = FINGERPRINT_RE.exec(entry)?.[1];
    if (blob) {
      fingerprints.push(fingerprint(blob));
      types.push(keyType(blob));
    } else if (print) {
      fingerprints.push(`SHA256:${print}`);
    } else {
      throw new SSHHostKeyError(
        `${target.pinSetting} is not a host key: use a fingerprint (SHA256: and 43 characters) or a public key line (ssh-ed25519 AAAA...).`,
      );
    }
  }
  return { fingerprints, types };
}

function readKnownHosts(setting: string): KnownKey[] {
  if (setting) {
    const path = setting.replace(/^~(?=$|[\\/])/, () => homedir());
    try {
      return parseKnownHosts(readFileSync(path, "utf8"));
    } catch (error) {
      throw new SSHHostKeyError(`Cannot read the known_hosts file in HOMELAB_KNOWN_HOSTS (${(error as Error).message}).`);
    }
  }
  const system = process.platform === "win32"
    ? join(process.env.PROGRAMDATA || `${process.env.SYSTEMDRIVE || "C:"}\\ProgramData`, "ssh")
    : "/etc/ssh";
  const own = [join(homedir(), ".ssh", "known_hosts"), join(homedir(), ".ssh", "known_hosts2")];
  const shared = [join(system, "ssh_known_hosts"), join(system, "ssh_known_hosts2")];
  return [...own, ...shared].flatMap((path) => {
    try {
      return parseKnownHosts(readFileSync(path, "utf8"));
    } catch (error) {
      // Like OpenSSH, go on without a shared file this user may not read. One's
      // own file is different: without it, a known node would look unknown.
      if (shared.includes(path) || ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return [];
      throw new SSHHostKeyError(`Cannot read a known_hosts file (${(error as Error).message}).`);
    }
  });
}

/** The key lines of a known_hosts file; comments, broken lines and certificate authorities are skipped. */
export function parseKnownHosts(text: string): KnownKey[] {
  return text.replace(/^\ufeff/, "").split(/\r?\n/).flatMap((line) => {
    const match = /^\s*(?:(@\S+)\s+)?([^\s#@]\S*)\s+(.+)$/.exec(line);
    if (!match || (match[1] && match[1] !== "@revoked")) return [];
    const blob = parsePublicKey(match[3]);
    return blob && match[3].startsWith(keyType(blob)) ? [{ revoked: match[1] === "@revoked", blob, names: match[2] }] : [];
  });
}

/** Whether a known_hosts name field covers `name`: hashed, or patterns with * ? and !. */
export function namesMatch(names: string, name: string): boolean {
  const hash = /^\|1\|([A-Za-z0-9+/=]+)\|([A-Za-z0-9+/=]+)$/.exec(names);
  if (hash) {
    const wanted = Buffer.from(hash[2], "base64");
    const actual = createHmac("sha1", Buffer.from(hash[1], "base64")).update(name).digest();
    return wanted.length === actual.length && timingSafeEqual(wanted, actual);
  }
  if (names.startsWith("|")) return false; // A hashed name that is not well-formed.
  let found = false;
  for (const entry of names.toLowerCase().split(",")) {
    const negated = entry.startsWith("!");
    if (!wildcardMatch(negated ? entry.slice(1) : entry, name)) continue;
    if (negated) return false;
    found = true;
  }
  return found;
}

/** Linear-time * and ? matching, so a strange file cannot stall the server. */
function wildcardMatch(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    if (p < pattern.length && pattern[p] === "*") {
      star = p++;
      mark = t;
    } else if (p < pattern.length && (pattern[p] === "?" || pattern[p] === text[t])) {
      p++;
      t++;
    } else if (star >= 0) {
      p = star + 1;
      t = ++mark;
    } else {
      return false;
    }
  }
  while (pattern[p] === "*") p++;
  return p === pattern.length;
}

/** Load what is known about a node's key; settings that cannot be used throw here, before connecting. */
export function hostKeyCheck(target: HostKeyTarget): HostKeyCheck {
  const pins = target.pin.trim() ? parsePins(target) : undefined;
  if (pins && pins.fingerprints.length === 0) throw new SSHHostKeyError(`${target.pinSetting} is empty.`);
  // With a pin, the default files are not needed, so a problem reading them must not matter.
  const known = pins && !target.knownHosts ? [] : readKnownHosts(target.knownHosts);
  const host = target.host.toLowerCase();
  const name = target.port === 22 ? host : `[${host}]:${target.port}`;
  const own = known.filter((k) => !k.revoked && namesMatch(k.names, name));
  // Like OpenSSH: without an entry for this port, one for the plain host name also
  // vouches for it by a match, but a different key there is no sign of a change.
  const anyPort = target.port === 22 || own.length > 0 ? [] : known.filter((k) => !k.revoked && namesMatch(k.names, host));
  const revoked = known.filter((k) => k.revoked && (namesMatch(k.names, name) || namesMatch(k.names, host)));

  const types = pins ? pins.types : [...own, ...anyPort].map((k) => keyType(k.blob));
  const preferred = ALGORITHMS.filter((a) => types.includes(a) || (a.startsWith("rsa-") && types.includes("ssh-rsa")));

  return {
    algorithms: [...preferred, ...ALGORITHMS.filter((a) => !preferred.includes(a))],
    verify(key) {
      const matches = (k: KnownKey) => k.blob.equals(key);
      const shown = `${keyType(key)} ${fingerprint(key)}`;
      const where = target.port === 22 ? target.host : `${target.host}:${target.port}`;
      if (revoked.some(matches)) {
        throw new SSHHostKeyError(
          `Connection refused: ${where} uses a host key marked as revoked in known_hosts (${shown}).`,
          "Do not connect until the node has a new host key.",
        );
      }
      if (pins) {
        if (pins.fingerprints.includes(fingerprint(key))) return;
        throw new SSHHostKeyError(
          `Connection refused: the host key of ${where} does not match ${target.pinSetting} (it presented ${shown}).`,
          `${CHANGED} If the change is expected, ${readOnNode(key)} and update ${target.pinSetting}. ${OWNER}`,
        );
      }
      if ([...own, ...anyPort].some(matches)) return;
      const login = `ssh ${target.port === 22 ? "" : `-p ${target.port} `}${target.username}@${target.host}`;
      if (own.length > 0) {
        throw new SSHHostKeyError(
          `Connection refused: the host key of ${where} has changed (it presented ${shown}).`,
          `${CHANGED} If the change is expected, ${readOnNode(key)}, then run on this computer: ` +
            `ssh-keygen -R "${name}" and then "${login}". ${OWNER}`,
        );
      }
      const elsewhere = known.some((k) => !k.revoked && matches(k))
        ? " The same key is in known_hosts under another name for this host."
        : "";
      throw new SSHHostKeyError(
        `Connection refused: the host key of ${where} is not known on this computer (it presented ${shown}).${elsewhere}`,
        `Run "${login}" once on this computer. When it shows the fingerprint, ${readOnNode(key)}, and answer yes only if they are equal. ` +
          `Or set ${target.pinSetting} to the fingerprint you read on the node. ${OWNER}`,
      );
    },
  };
}

const CHANGED = "Another machine may be answering in place of the node, or its system was reinstalled.";
const OWNER = "This check is for the owner of the node; an assistant must not accept a key for them.";

/** How to read the genuine fingerprint; the key's file name follows its type. */
function readOnNode(key: Buffer): string {
  const type = keyType(key);
  const file = type === "ssh-ed25519" ? "ed25519" : type.startsWith("ecdsa") ? "ecdsa" : "rsa";
  return `compare it with the output of "ssh-keygen -lf /etc/ssh/ssh_host_${file}_key.pub" on the node's own screen`;
}
