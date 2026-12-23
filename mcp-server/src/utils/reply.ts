import { completeJson } from "./json-output.js";
import { maxOutputBytes, TailBuffer } from "./output.js";
import { redact } from "./secrets.js";

function isJson(text: string): boolean {
  if (!/^\s*[[{]/.test(text)) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The text a tool returns: credentials hidden first, then cut to the output
 * budget. The order matters, because half a credential is not recognized.
 * JSON that is too long is an error, since a piece of it cannot be parsed.
 */
export function limitReply(text: string): string {
  const safe = redact(text);
  const reply = new TailBuffer(maxOutputBytes());
  reply.push(Buffer.from(safe));
  if (!reply.truncated) return safe;
  return isJson(safe) ? completeJson(reply.toString()) : reply.toString();
}
