/**
 * The one place that turns a value into a single shell word. Every tool and
 * util that puts a value into a remote command quotes it here, so there is a
 * single helper to audit for how arguments reach the shell.
 */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/** systemd unit names: letters, digits, '@', '.', '_', ':' and '-'. */
export const UNIT_RE = /^[A-Za-z0-9@._:-]+$/;
export const UNIT_RE_MESSAGE = "Unit names may contain only letters, digits, '@', '.', '_', ':' and '-'";

/** One Ntfy topic name. */
export const TOPIC_RE = /^[-_A-Za-z0-9]{1,64}$/;
/** Ntfy topic names joined with commas. */
export const TOPIC_LIST_RE = /^[-_A-Za-z0-9]{1,64}(,[-_A-Za-z0-9]{1,64})*$/;
