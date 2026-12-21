import { nodeSetting } from "./ssh-api.js";

/** Absolute paths with only letters, digits, '.', '_', '-' and '/'. */
export const PATH_RE = /^\/[A-Za-z0-9._\/-]+$/;

/**
 * A path setting for a node (per-node overridable), validated so the error
 * names the setting instead of failing later in the remote shell. Returns
 * null when the setting and fallback are unset or "none".
 */
export function pathSetting(node: string | undefined, key: string, fallback?: string): string | null {
  const raw = nodeSetting(node, key);
  const value = raw === undefined ? fallback : raw.trim();
  if (!value || value === "none") return null;
  if (!PATH_RE.test(value)) {
    throw new Error(`${key} must be an absolute path on the node (letters, digits, '.', '_', '-', '/').`);
  }
  return value;
}

/** Like pathSetting, for settings that always have a default. */
export function requiredPathSetting(node: string | undefined, key: string, fallback: string): string {
  const raw = nodeSetting(node, key)?.trim();
  const value = raw || fallback;
  if (!PATH_RE.test(value)) {
    throw new Error(`${key} must be an absolute path on the node (letters, digits, '.', '_', '-', '/').`);
  }
  return value;
}
