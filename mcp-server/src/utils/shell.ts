import { z } from "zod";

/**
 * The one way to build a remote command: the `sh` template. Text written in
 * the template is the command; every interpolated value becomes exactly one
 * quoted shell word, whatever it contains. execSSH accepts only the
 * ShellCommand this produces, so a command cannot be put together from plain
 * strings (shell.test.ts and the type checker both enforce it).
 */

/**
 * Quote a value as a single word. Quotes and the backslashes that some
 * shells treat specially inside single quotes (before a quote, another
 * backslash or the end) are moved outside, so sh, bash, zsh and fish agree.
 */
function quoteWord(value: string): string {
  // The command travels as a C string; a NUL would cut it off mid-quote.
  if (value.includes("\0")) throw new Error("Values sent to the node cannot contain NUL characters.");
  return `'${value.replace(/\\{2,}|\\(?='|$)|'/g, (m) => (m === "'" ? "'\\''" : `'${"\\\\".repeat(m.length)}'`))}'`;
}

/** Set once below; keeps the constructor out of reach of other modules. */
let create: (text: string, input?: CommandInput) => ShellCommand;

/** Data for a command's standard input, with a description that is safe to show. */
export interface CommandInput {
  text: string;
  note: string;
}

/** A remote command built by `sh`. The private field makes strings and look-alikes a type error. */
export class ShellCommand {
  readonly #text: string;
  readonly #input: CommandInput | undefined;

  private constructor(text: string, input?: CommandInput) {
    this.#text = text;
    this.#input = input;
  }

  static {
    create = (text, input) => new ShellCommand(text, input);
  }

  toString(): string {
    return this.#text;
  }

  /** Data sent on the command's standard input, followed by end of file. */
  get input(): CommandInput | undefined {
    return this.#input;
  }

  /**
   * The same command with data for its standard input: request bodies and
   * credentials go here, so they are neither shell text nor visible in the
   * node's process list. `note` describes the data in previews and dry
   * runs; the data itself is never shown.
   */
  withInput(text: string, note: string): ShellCommand {
    if (this.#input) throw new Error("A command can have only one input.");
    return new ShellCommand(this.#text, { text, note });
  }

  /** The command and a description of its input, for previews and dry runs. */
  describe(): string {
    return this.#input ? `${this.#text}\n(input: ${this.#input.note})` : this.#text;
  }

  /** True only for commands made here, whatever the type checker was told. */
  static is(value: unknown): value is ShellCommand {
    return typeof value === "object" && value !== null && #text in value;
  }
}

/** The input of the parts of a command; the parts share one standard input, so only one may have any. */
function onlyInput(values: readonly unknown[]): CommandInput | undefined {
  const inputs = values.flat().flatMap((v) => (ShellCommand.is(v) && v.input ? [v.input] : []));
  if (inputs.length > 1) throw new Error("A command can have only one input.");
  return inputs[0];
}

/** A value `sh` accepts: text becomes one word, a list one word per item, a command is inserted as it is. */
export type ShellValue = string | number | ShellCommand | ReadonlyArray<string | ShellCommand>;

/**
 * Follows quotes and $( ) through the literal text of a template, so a value
 * placed inside quotes (where quoting it again would break out) is refused.
 */
class QuoteTracker {
  private stack: Array<"plain" | "double" | "single"> = ["plain"];
  private depth: number[] = [0];

  get state(): "plain" | "double" | "single" {
    return this.stack[this.stack.length - 1];
  }

  get balanced(): boolean {
    return this.stack.length === 1 && this.state === "plain";
  }

  feed(text: string): void {
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (this.state === "single") {
        if (c === "'") this.stack.pop();
        continue;
      }
      if (c === "`") throw new Error("Use $( ) in a command template, not backticks.");
      if (c === "$" && i === text.length - 1) {
        // $'...' and $"..." are quoting forms of their own in some shells.
        throw new Error("A command template cannot end a part with a dollar sign.");
      }
      if (c === "\\") {
        // A trailing backslash would escape the first character of a value.
        if (i === text.length - 1) throw new Error("A command template cannot end a part with a backslash.");
        i++;
      } else if (c === "$" && text[i + 1] === "(") {
        this.stack.push("plain");
        this.depth.push(0);
        i++;
      } else if (c === '"') {
        if (this.state === "double") this.stack.pop();
        else this.stack.push("double");
      } else if (this.state === "plain") {
        if (c === "'") this.stack.push("single");
        else if (c === "(") this.depth[this.depth.length - 1]++;
        else if (c === ")") {
          if (this.depth[this.depth.length - 1] > 0) this.depth[this.depth.length - 1]--;
          else if (this.depth.length > 1) {
            this.stack.pop();
            this.depth.pop();
          }
        }
      }
    }
  }
}

function render(value: ShellValue, state: "plain" | "double" | "single"): string {
  // Plain digits mean the same thing in every quoting context.
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error("Numbers in a command must be whole and not negative.");
    return String(value);
  }
  if (state !== "plain") throw new Error("A command template has a value inside quotes; put it outside them.");
  if (typeof value === "string") return quoteWord(value);
  if (ShellCommand.is(value)) return value.toString();
  if (Array.isArray(value)) return value.map((v) => render(v, state)).join(" ");
  throw new Error("Unsupported value in a command template.");
}

/** Build a remote command: sh`docker logs --tail ${lines} ${service}`. */
export function sh(literals: TemplateStringsArray, ...values: ShellValue[]): ShellCommand {
  // Called as a plain function, `literals` could be caller-supplied text.
  if (!Array.isArray(literals) || !Array.isArray(literals.raw) || !Object.isFrozen(literals)) {
    throw new Error("Use sh as a template tag.");
  }
  const quotes = new QuoteTracker();
  let text = "";
  literals.forEach((part, i) => {
    quotes.feed(part);
    text += part;
    if (i < values.length) text += render(values[i], quotes.state);
  });
  if (!quotes.balanced) throw new Error("A command template has unbalanced quotes.");
  return create(text, onlyInput(values));
}

/** Nothing: for an optional part of a command. */
export const NOTHING = sh``;

/** Join commands or words with a fixed separator. */
export function joinCommands(parts: readonly ShellCommand[], separator: " " | "; " | " && "): ShellCommand {
  if (!parts.every((p) => ShellCommand.is(p))) throw new Error("Only commands built with sh can be joined.");
  if (![" ", "; ", " && "].includes(separator)) throw new Error("Unsupported separator.");
  return create(parts.join(separator), onlyInput(parts));
}

/**
 * A command line the user wrote, run exactly as given. Only for
 * homelab_nodeExec, whose purpose this is and which asks for confirmation;
 * a test fails if anything else calls it.
 */
export function userCommandLine(text: string): ShellCommand {
  if (text.includes("\0")) throw new Error("Commands cannot contain NUL characters.");
  return create(text);
}

/** Text that is shown or passed on as one line: anything but control characters. */
const ONE_LINE_RE = /^[^\u0000-\u001f\u007f]+$/;
const ONE_LINE_MESSAGE = "Use a single line without control characters";

/** One line of free text (patterns, tags, titles); spaces, quotes and any language are fine. */
export const lineSchema = () => z.string().regex(ONE_LINE_RE, ONE_LINE_MESSAGE).max(4096);

/** An optional field where clients may send "" for "not set"; anything else must match. */
export function optionalText(schema: z.ZodString) {
  return z
    .string()
    .superRefine((value, ctx) => {
      if (value === "") return;
      const issue = schema.safeParse(value).error?.issues[0];
      if (issue) ctx.addIssue({ code: "custom", message: issue.message });
    })
    .optional();
}

/** An absolute path on the node, or one in the SSH user's home (~, ~/dir). */
export const nodePathSchema = () =>
  lineSchema().regex(/^(?:\/|~(?:\/|$))/, "Use an absolute path (/srv/data) or one in your home directory (~/data)");

/** A path word; ~ is expanded by the shell, the rest is data. */
export function pathWord(path: string): ShellCommand {
  if (path === "~") return sh`"$HOME"`;
  if (path.startsWith("~/")) return sh`"$HOME"/${path.slice(2)}`;
  return sh`${path}`;
}

/** Docker container names and IDs, with the "/" docker itself puts in front of names. */
export const containerSchema = () =>
  z.string().regex(
    /^\/?[A-Za-z0-9][A-Za-z0-9_.-]*$/,
    "Container names start with a letter or digit and contain only letters, digits, '_', '.' and '-'",
  );

/** A restic snapshot: an ID or "latest", optionally with a folder inside it (latest:/srv/data). */
export const snapshotSchema = () =>
  z.string().regex(
    /^(?:latest|[0-9a-f]{1,64})(?::[^\u0000-\u001f\u007f]+)?$/,
    'Use a snapshot ID from homelab_backupList or "latest"',
  );

/** systemd unit names: letters, digits, '@', '.', '_', ':', '-' and '\' (as in dev-disk\x2dlabel). */
export const UNIT_RE = /^[A-Za-z0-9@._:\\-]+$/;
export const UNIT_RE_MESSAGE = "Unit names may contain only letters, digits, '@', '.', '_', ':', '\\' and '-'";

/** One Ntfy topic name. */
export const TOPIC_RE = /^[-_A-Za-z0-9]{1,64}$/;
/** Ntfy topic names joined with commas. */
export const TOPIC_LIST_RE = /^[-_A-Za-z0-9]{1,64}(,[-_A-Za-z0-9]{1,64})*$/;
