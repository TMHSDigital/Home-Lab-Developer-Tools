/**
 * Output buffering for execSSH: keep the last HOMELAB_MAX_OUTPUT_BYTES and
 * mark the cut with a line that starts with TRUNCATION_MARKER.
 */

/** Start of the line TailBuffer puts before truncated output; json-output looks for it. */
export const TRUNCATION_MARKER = "[output truncated:";

const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;

/** Max bytes of stdout/stderr kept per command (HOMELAB_MAX_OUTPUT_BYTES, default 1 MiB). */
export function maxOutputBytes(): number {
  const n = Number(process.env.HOMELAB_MAX_OUTPUT_BYTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_OUTPUT_BYTES;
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
      // Skip UTF-8 continuation bytes left over from the cut.
      let start = 0;
      while (start < buf.length && start < 4 && (buf[start] & 0xc0) === 0x80) start++;
      // Start at a whole line when one is near: half a line can be the end of a
      // credential, which redact() would no longer recognize.
      const lineEnd = buf.subarray(0, MAX_PARTIAL_LINE).indexOf(0x0a);
      if (lineEnd >= 0 && buf.length > MAX_PARTIAL_LINE) start = lineEnd + 1;
      buf = buf.subarray(start);
      return `${TRUNCATION_MARKER} showing last ${buf.length} of ${this.total} bytes]\n` + buf.toString("utf8");
    }
    return buf.toString("utf8");
  }
}
