import { posix } from "node:path";
import { UnsafeCommandError } from "./errors.js";

/**
 * A last safety net against a few catastrophic commands, whoever wrote them.
 * It reads the command the way a shell splits it, but it is best effort: a
 * script, a variable or an encoded text can always hide a command from it.
 * What protects tool arguments is the quoting in shell.ts, not this.
 */

const FORK_BOMB = /([\w:]{1,32})\s*\(\)\s*\{\s*\1\s*\|\s*\1\s*&\s*\}\s*;\s*\1/;

/** Stands in a word's text where a command or process substitution was. */
const SUBSTITUTION = "\u0000";
const MAX_DEPTH = 12;

interface Word {
  text: string;
  /** Commands inside $(...), `...`, <(...) or >(...) in this word. */
  inner: string[];
}
interface SimpleCommand {
  words: Word[];
  /** Files the command writes to with > or >>. */
  writes: string[];
  /** Text given as standard input by a here-document or here-string. */
  input: string;
}
type Pipeline = SimpleCommand[];

/** The text up to the parenthesis that closes the one before `start`, and where to go on. */
function untilClosed(text: string, start: number): [string, number] {
  let depth = 1;
  let quote = "";
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && quote !== "'") i++;
    else if (quote) {
      if (c === quote) quote = "";
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return [text.slice(start, i), i + 1];
  }
  return [text.slice(start), text.length];
}

/** Split a command line into pipelines of simple commands, without quotes. */
function parse(text: string): Pipeline[] {
  const pipelines: Pipeline[] = [];
  let pipeline: Pipeline = [];
  let command: SimpleCommand = { words: [], writes: [], input: "" };
  /** Here-documents whose text starts after the next line break. */
  let documents: Array<{ command: SimpleCommand; end: string; tabs: boolean }> = [];
  let word: Word | undefined;
  let redirect = "";
  let i = 0;

  const add = (part: string) => { (word ??= { text: "", inner: [] }).text += part; };
  const endWord = () => {
    if (!word) return;
    if (redirect.includes(">")) command.writes.push(word.text);
    if (redirect === "<<<") command.input += `${word.text}\n`;
    if (redirect === "<<" || redirect === "<<-") documents.push({ command, end: word.text, tabs: redirect === "<<-" });
    // A redirect's target is no argument, but commands inside it still run.
    if (!redirect) command.words.push(word);
    else if (word.inner.length > 0) command.words.push({ text: "", inner: word.inner });
    redirect = "";
    word = undefined;
  };
  const endCommand = () => {
    endWord();
    redirect = "";
    if (command.words.length > 0 || command.writes.length > 0) pipeline.push(command);
    command = { words: [], writes: [], input: "" };
  };
  const endPipeline = () => {
    endCommand();
    if (pipeline.length > 0) pipelines.push(pipeline);
    pipeline = [];
  };
  const substitution = (from: number) => {
    const [body, next] = untilClosed(text, from);
    add(SUBSTITUTION);
    word!.inner.push(body);
    i = next;
  };
  const backticks = () => {
    let body = "";
    for (i++; i < text.length && text[i] !== "`"; i++) {
      if (text[i] === "\\" && i + 1 < text.length) i++;
      body += text[i];
    }
    i++;
    add(SUBSTITUTION);
    word!.inner.push(body);
  };

  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === "\\") {
      if (next !== "\n") add(next ?? "");
      i += 2;
    } else if (c === "'" || (c === "$" && next === "'")) {
      const start = i + (c === "$" ? 2 : 1);
      const end = text.indexOf("'", start);
      add(text.slice(start, end < 0 ? undefined : end));
      i = end < 0 ? text.length : end + 1;
    } else if (c === '"') {
      add("");
      for (i++; i < text.length && text[i] !== '"';) {
        if (text[i] === "\\") {
          if (text[i + 1] !== "\n") add(text[i + 1] ?? "");
          i += 2;
        } else if (text[i] === "$" && text[i + 1] === "(") substitution(i + 2);
        else if (text[i] === "`") backticks();
        else add(text[i++]);
      }
      i++;
    } else if (c === "$" && next === "(") substitution(i + 2);
    else if ((c === "<" || c === ">") && next === "(") substitution(i + 2);
    else if (c === "`") backticks();
    else if (c === "#" && !word) {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "<" || c === ">" || (c === "&" && next === ">")) {
      if (word && /^\d+$/.test(word.text)) word = undefined; // 2>file
      endWord();
      const operator = /^(?:&>>?|<<<|<<-?|<>|<&|>>|>\||>&|[<>])/.exec(text.slice(i, i + 3))![0];
      redirect = operator;
      i += operator.length;
    } else if (c === "|" && next !== "|") {
      endCommand();
      i += next === "&" ? 2 : 1;
    } else if (c === "(" && pipeline.length > 0 && !word && command.words.length === 0) {
      i++; // A group right after a pipe reads from it: a | (b)
    } else if (/[;&|()\n]/.test(c)) {
      endPipeline();
      i++;
      if (c !== "\n") continue;
      for (const { command: reader, end, tabs } of documents) {
        while (i < text.length) {
          const lineEnd = text.indexOf("\n", i);
          const line = text.slice(i, lineEnd < 0 ? undefined : lineEnd).replace(tabs ? /^\t+/ : /^$/, "");
          i = lineEnd < 0 ? text.length : lineEnd + 1;
          if (line === end) break;
          reader.input += `${line}\n`;
        }
      }
      documents = [];
    } else if (/\s/.test(c)) {
      endWord();
      i++;
    } else {
      add(c);
      i++;
    }
  }
  endPipeline();
  return pipelines;
}

const KEYWORDS = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "{", "}", "coproc"]);

/** Programs that run the command in their arguments, with their options that take a value. */
const WRAPPERS: Record<string, { values?: string; long?: string[]; operands?: number }> = {
  sudo: { values: "ugpCThDRUrt", long: ["user", "group", "prompt", "chdir", "host", "close-from", "chroot", "role", "type"] },
  doas: { values: "uC" },
  env: { values: "uC", long: ["unset", "chdir"] },
  nohup: {}, setsid: {}, exec: { values: "a" }, builtin: {}, busybox: {}, toybox: {}, command: {},
  nice: { values: "n", long: ["adjustment"] },
  ionice: { values: "cn", long: ["class", "classdata"] },
  timeout: { values: "sk", long: ["signal", "kill-after"], operands: 1 },
  stdbuf: { values: "ioe", long: ["input", "output", "error"] },
  xargs: { values: "InPdLsaE", long: ["replace", "max-args", "max-procs", "delimiter", "max-lines", "max-chars", "arg-file"] },
  chroot: { operands: 1 },
  time: { values: "fo", long: ["format", "output"] },
  "systemd-run": { values: "puEtMH", long: ["property", "unit", "setenv", "uid", "gid", "slice", "description", "working-directory"] },
};

const SHELLS = /^(?:ba|da|z|k|mk|a|fi)?sh$/;
const INTERPRETERS = /^(?:python|perl|ruby|node|php)[\d.]*$/;
const BLOCK_DEVICE =
  /^\/dev\/(?:(?:sd|hd|vd|xvd)[a-z*?]+\d*|nvme\d+(?:n\d+(?:p\d+)?)?|mmcblk\d+(?:p\d+|boot\d)?|loop\d+|dm-\d+|md\d+(?:p\d+)?|(?:mapper|disk)\/.+|root)$/;
/** Directories a system cannot run without, and the home directories. */
const SYSTEM_DIR = /^\/(?:bin|boot|dev|etc|home|lib|lib64|proc|root|sbin|sys|usr|var)(?:\/\*)?$/;
/** Programs that run a command given somewhere in their arguments. */
const RUNNERS = new Set(["docker", "podman", "nsenter", "unshare", "flock", "watch", "script", "runuser", "su", "strace", "parallel"]);

const nameOf = (word: Word | undefined) => (word ? word.text.slice(word.text.lastIndexOf("/") + 1) : "");

/** The command that really runs: without assignments, shell keywords, sudo and the like. */
function unwrap(words: Word[], from = 0): Word[] {
  let at = from;
  for (;;) {
    const first = words[at];
    if (!first) return [];
    if (KEYWORDS.has(first.text) || /^[A-Za-z_]\w*\+?=/.test(first.text) || (first.text === "" && first.inner.length > 0)) {
      at++;
      continue;
    }
    if (first.text === "function") {
      at += 2;
      continue;
    }
    const name = nameOf(first);
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined;
    if (!wrapper) return words.slice(at);
    at++;
    for (; at < words.length && /^-./.test(words[at].text); at++) {
      const option = words[at].text;
      if (option === "--") {
        at++;
        break;
      }
      if (name === "command" && /^-[vV]/.test(option)) return []; // Only looks the name up.
      if (option.startsWith("--")) {
        if (wrapper.long?.includes(option.slice(2))) at++;
      } else {
        // The value follows as the next word unless it is attached: -n10.
        const letter = [...option.slice(1)].findIndex((l) => wrapper.values?.includes(l));
        if (letter >= 0 && letter === option.length - 2) at++;
      }
    }
    at += wrapper.operands ?? 0;
  }
}

/** Options and operands; everything after "--" is an operand. */
function split(args: string[]): { short: string; long: string[]; operands: string[] } {
  const result = { short: "", long: [] as string[], operands: [] as string[] };
  let options = true;
  for (const arg of args) {
    if (options && arg === "--") options = false;
    else if (options && arg.startsWith("--")) result.long.push(arg.slice(2));
    else if (options && /^-./.test(arg)) result.short += arg.slice(1);
    else result.operands.push(arg);
  }
  return result;
}

/** GNU tools accept any unambiguous beginning of a long option. */
const isRecursive = (short: string, long: string[]) => /r/i.test(short) || long.some((o) => o.length >= 3 && "recursive".startsWith(o));

const tidy = (path: string) => posix.normalize(path).replace(/(.)\/$/, "$1");
const isRoot = (path: string) => path.startsWith("/") && /^\/(?:\.?\*)?$/.test(tidy(path));
const isSystem = (path: string) => isRoot(path) || path.startsWith("/{") || (path.startsWith("/") && SYSTEM_DIR.test(tidy(path)));

function dangerOf(words: Word[], writes: string[] = [], inRoot = false): string | undefined {
  if (writes.some((path) => BLOCK_DEVICE.test(path))) return "write to block device";
  if (writes.includes("/proc/sysrq-trigger")) return "host power off";
  const name = nameOf(words[0]);
  const args = words.slice(1).map((w) => w.text);
  const { short, long, operands } = split(args);
  const devices = args.some((a) => BLOCK_DEVICE.test(a));

  if (name === "rm" && isRecursive(short, long) &&
    operands.some((o) => isSystem(o) || (inRoot && /^(?:\.\/)?\.?\*$|^\.\/?$/.test(o)))) return "rm -rf /";
  if (name === "find" && args.includes("-delete") && isRoot(operands[0] ?? "") &&
    args.slice(1).every((a) => ["-delete", "-xdev", "-mount", "-depth"].includes(a))) return "rm -rf /";
  if (/^mkfs(?:\.|$)|^mke2fs$/.test(name) && args.some((a) => a.startsWith("/dev/")) &&
    !(/ext\d$|^mke2fs$/.test(name) && args.includes("-n"))) return "mkfs on block device";
  if (name === "wipefs" && devices && (/a/.test(short) || long.includes("all"))) return "wipefs on block device";
  if (["tee", "shred", "blkdiscard"].includes(name) && devices) return "write to block device";
  if (name === "tee" && args.includes("/proc/sysrq-trigger")) return "host power off";
  if (name === "dd" && args.some((a) => a.startsWith("of=") && BLOCK_DEVICE.test(a.slice(3)))) return "dd to block device";
  if (
    name === "chmod" && (/R/.test(short) || long.some((o) => o.length >= 3 && "recursive".startsWith(o))) &&
    operands.slice(1).some(isRoot) && /^(?:[0-7]?777|(?:a|ugo|)[+=]rwx)$/.test(operands[0])
  ) return "chmod -R 777 /";

  if (name === "shutdown") {
    const off = /[hHP]/.test(short) || long.some((o) => ["halt", "poweroff"].includes(o));
    const harmless = /[rck]/.test(short) || long.some((o) => ["reboot", "show", "help", "version"].includes(o));
    if (off || !harmless) return "host power off";
  }
  if (name === "halt" || name === "poweroff") return "host power off";
  if (name === "reboot" && (/p/.test(short) || long.some((o) => ["halt", "poweroff"].includes(o)))) return "host power off";
  if ((name === "init" || name === "telinit") && operands[0] === "0") return "host power off";
  if (name === "systemctl" || name === "loginctl") {
    const verbs = args.filter((a, i) => !a.startsWith("-") && !/^-[HMtpnos]$/.test(args[i - 1] ?? ""));
    if (["halt", "poweroff"].includes(verbs[0])) return "host power off";
    if (["start", "isolate"].includes(verbs[0]) && verbs.slice(1).some((v) => /^(?:systemd-)?(?:poweroff|halt|runlevel0)(?:\.|$)/.test(v))) {
      return "host power off";
    }
  }
  return undefined;
}

const isDownload = (words: Word[]) => ["curl", "wget"].includes(nameOf(words[0]));
const downloads = (word: Word | undefined) =>
  word?.inner.some((body) => parse(body).some((pipeline) => pipeline.some((c) => isDownload(unwrap(c.words))))) ?? false;

/** The index of the text after a shell's -c, or -1. */
function scriptIndex(words: Word[]): number {
  const flag = words.findIndex((w, i) => i > 0 && /^-[a-zA-Z]*c$/.test(w.text));
  if (flag < 0) return -1;
  const at = words.findIndex((w, i) => i > flag && !/^[-+]/.test(w.text));
  return at;
}

/** Whether a program at the end of a pipe runs what it reads. */
function runsInput(words: Word[]): boolean {
  const name = nameOf(words[0]);
  // sh -c 'text' and sh file read the input as data; sh and sh -s run it.
  if (SHELLS.test(name)) {
    if (scriptIndex(words) > 0) return false;
    return words.some((w, i) => i > 0 && /^-[a-z]*s$/.test(w.text)) || words.slice(1).every((w) => /^[-+]|^\/dev\/(?:stdin|fd\/0)$/.test(w.text));
  }
  // With -c, -m, -e or a file, an interpreter treats its input as data.
  return INTERPRETERS.test(name) && words.slice(1).every((w) => w.text.startsWith("-") && !/^-[a-zA-Z]*[cmenr]/.test(w.text));
}

function find(text: string, depth: number): string | undefined {
  if (depth > MAX_DEPTH) return "commands nested too deeply to check";
  let inRoot = false;
  for (const pipeline of parse(text)) {
    let downloading = false;
    /** What the previous command certainly writes to the pipe. */
    let piped = "";
    for (const { words: all, writes, input } of pipeline) {
      const words = unwrap(all);
      const danger = dangerOf(words, writes, inRoot);
      if (danger) return danger;
      const name = nameOf(words[0]);
      if (name === "cd") inRoot = isRoot(words.find((w, i) => i > 0 && !w.text.startsWith("-"))?.text ?? "");

      // Text that is run as a command of its own.
      const scripts: string[] = [];
      if (runsInput(words)) {
        if (downloading) return "curl|sh pipe";
        scripts.push(input || piped);
      }
      downloading ||= isDownload(words);
      const rest = () => words.slice(1).map((w) => w.text).join(" ");
      piped = ["echo", "printf"].includes(name) ? rest() : input;

      if (SHELLS.test(name) || name === "su") {
        const at = scriptIndex(words);
        if (at > 0) {
          scripts.push(words[at].text);
          if (words[at].text.trimStart().startsWith(SUBSTITUTION) && downloads(words[at])) return "curl|sh pipe";
        } else if (words.slice(1).some((w) => (w.text === SUBSTITUTION || w.text === "") && downloads(w))) return "curl|sh pipe";
      }
      if (name === "eval") scripts.push(rest());
      if (["eval", "source", "."].includes(name) && words[1]?.text.startsWith(SUBSTITUTION) && downloads(words[1])) return "curl|sh pipe";
      if (name === "ssh") scripts.push(words.slice(sshCommand(words)).map((w) => w.text).join(" "));
      if (name === "find" || RUNNERS.has(name)) {
        for (let at = 1; at < Math.min(words.length, 64); at++) {
          if (name === "find" ? !/^-(?:exec|ok)(?:dir)?$/.test(words[at - 1].text) : !startsCommand(name, words, at)) continue;
          const nested = unwrap(words, at);
          const found = dangerOf(nested);
          if (found) return found;
          const script = SHELLS.test(nameOf(nested[0])) ? scriptIndex(nested) : -1;
          if (script > 0) scripts.push(nested[script].text);
          else if (["watch", "flock", "script"].includes(name) && /\s/.test(words[at].text)) scripts.push(words[at].text);
          if (script > 0) break;
        }
      }
      for (const script of scripts) {
        const found = script && find(script, depth + 1);
        if (found) return found;
      }
    }
    for (const body of pipeline.flatMap((c) => c.words.flatMap((w) => w.inner))) {
      const found = find(body, depth + 1);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Whether a runner's command may start at this word. Its options are not
 * known here, so rm and the shells count anywhere; other names, which can
 * just as well name a container, only right after a plain word.
 */
function startsCommand(runner: string, words: Word[], at: number): boolean {
  const name = nameOf(words[at]);
  if (name === "rm" ? !["rm", "volume", "image", "container", "network"].includes(words[at - 1].text) && at > 1 : SHELLS.test(name)) return true;
  return !["docker", "podman"].includes(runner);
}

/** The index of the remote command in ssh's arguments. */
function sshCommand(words: Word[]): number {
  let at = 1;
  while (at < words.length && words[at].text.startsWith("-")) at += /^-[bcDEeFIiJLlmOopQRSWw]$/.test(words[at].text) ? 2 : 1;
  return at + 1;
}

export function assertCommandSafe(command: string): void {
  if (process.env.HOMELAB_ALLOW_DANGEROUS_COMMANDS === "true") return;
  const danger = FORK_BOMB.test(command) ? "fork bomb" : find(command, 0);
  if (danger) throw new UnsafeCommandError(command, danger);
}
