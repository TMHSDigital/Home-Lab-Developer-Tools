import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Output limits. execSSH reads up to maxReadBytes(), so tools can parse a
 * whole reply; limitReply cuts what a tool returns to maxOutputBytes(). Both
 * keep the end and mark the cut with a line that starts with TRUNCATION_MARKER.
 */

/** Start of the line TailBuffer puts before truncated output; json-output looks for it. */
export const TRUNCATION_MARKER = "[output truncated:";

const DEFAULT_MAX_OUTPUT_BYTES = 128 * 1024;
/** Read at least this much, however little is returned. */
const MIN_READ_BYTES = 1024 * 1024;
const outputBudget = new AsyncLocalStorage<number>();

/** Divide the output budget between nodes in one fan-out call. */
export function withOutputBudget<T>(nodes: number, read: () => Promise<T>): Promise<T> {
  return outputBudget.run(Math.max(1, Math.floor(maxOutputBytes() / Math.max(1, nodes))), read);
}

/** Max bytes a tool returns, or one node's share of them (HOMELAB_MAX_OUTPUT_BYTES, default 128 KiB). */
export function maxOutputBytes(): number {
  const n = Number(process.env.HOMELAB_MAX_OUTPUT_BYTES);
  const configured = Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_MAX_OUTPUT_BYTES;
  return Math.min(configured, outputBudget.getStore() ?? configured);
}

/** Max bytes of stdout/stderr execSSH keeps per command. */
export function maxReadBytes(): number {
  return Math.max(MIN_READ_BYTES, maxOutputBytes());
}

/** Longest unfinished first line that is dropped after a cut. */
const MAX_PARTIAL_LINE = 8192;

/**
 * Collects raw output chunks and keeps only the last `maxBytes` bytes.
 * Decoding happens once at the end so multibyte UTF-8 characters split
 * across chunks are not corrupted.
 */
export class TailBuffer {
  private chunks: Buffer[] = [];
  private size = 0;
  private total = 0;

  constructor(private readonly maxBytes: number) {}

  push(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.size += chunk.length;
    this.total += chunk.length;
    while (this.size > this.maxBytes && this.chunks.length > 0) {
      const excess = this.size - this.maxBytes;
      const first = this.chunks[0];
      if (first.length <= excess) {
        this.chunks.shift();
        this.size -= first.length;
      } else {
        this.chunks[0] = first.subarray(excess);
        this.size -= excess;
      }
    }
  }

  get truncated(): boolean {
    return this.total > this.size;
  }

  toString(): string {
    let buf = Buffer.concat(this.chunks);
    if (this.truncated) {
      // Start at a whole line when one is near, and otherwise well past the cut:
      // it can leave the end of a credential, which redact() would not recognize.
      const lineEnd = buf.subarray(0, MAX_PARTIAL_LINE).indexOf(0x0a);
      let start = buf.length > MAX_PARTIAL_LINE ? (lineEnd >= 0 ? lineEnd + 1 : MAX_PARTIAL_LINE) : 0;
      // Skip UTF-8 continuation bytes left over from the cut.
      for (let i = 0; i < 3 && (buf[start] & 0xc0) === 0x80; i++) start++;
      buf = buf.subarray(start);
      return `${TRUNCATION_MARKER} showing last ${buf.length} of ${this.total} bytes]\n` + buf.toString("utf8");
    }
    return buf.toString("utf8");
  }
}
