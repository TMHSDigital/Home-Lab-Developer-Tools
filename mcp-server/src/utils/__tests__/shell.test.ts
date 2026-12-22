import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { execSSH } from "../ssh-api.js";
import { joinCommands, NOTHING, pathWord, sh, ShellCommand, userCommandLine } from "../shell.js";

describe("sh", () => {
  it("makes every text value one quoted word", () => {
    expect(String(sh`echo ${"a b"} ${"it's"} ${""} ${3}`)).toBe(`echo 'a b' 'it'\\''s' '' 3`);
    expect(String(sh`ls ${["a b", "c"]}`)).toBe("ls 'a b' 'c'");
  });

  it("inserts built commands as they are and joins with fixed separators", () => {
    expect(String(sh`{ ${sh`echo ${"x"}`}; }${NOTHING}`)).toBe("{ echo 'x'; }");
    expect(String(joinCommands([sh`a`, sh`b`], " && "))).toBe("a && b");
    expect(() => joinCommands(["a" as never], "; ")).toThrow();
    expect(() => joinCommands([sh`a`, sh`b`], " | " as never)).toThrow();
  });

  it("refuses a value inside quotes, where quoting would not hold", () => {
    expect(() => sh`echo "${"x"}"`).toThrow(/inside quotes/);
    expect(() => sh`echo '${"x"}'`).toThrow(/inside quotes/);
    expect(() => sh`echo "$(ls "${"x"}")"`).toThrow(/inside quotes/);
    expect(String(sh`echo "$(ls ${"x"})"`)).toBe(`echo "$(ls 'x')"`);
  });

  it("refuses templates that would change how the next value is read", () => {
    expect(() => sh`echo \\${"x"}`).toThrow(/backslash/);
    expect(() => sh`echo $${"x"}`).toThrow(/dollar/);
    expect(() => sh`echo 'open`).toThrow(/unbalanced/);
    expect(() => sh`echo $(ls`).toThrow(/unbalanced/);
  });

  it("refuses NUL characters, unusual numbers and other types", () => {
    expect(() => sh`echo ${"a\0b"}`).toThrow();
    expect(() => sh`echo ${-1}`).toThrow();
    expect(() => sh`echo ${NaN}`).toThrow();
    expect(() => sh`echo ${{ toString: () => "x" } as never}`).toThrow();
    expect(() => sh(["echo x"] as never)).toThrow(/template tag/);
  });

  it("carries input next to the command, through nesting, and only one", () => {
    const body = sh`curl -d @-`.withInput("private", "the body");
    const whole = joinCommands([sh`cd /`, sh`{ ${body}; }`], "; ");
    expect(whole.input?.text).toBe("private");
    expect(String(whole)).toBe("cd /; { curl -d @-; }");
    expect(whole.describe()).toBe("cd /; { curl -d @-; }\n(input: the body)");
    expect(() => sh`${body}; ${body}`).toThrow(/only one input/);
    expect(() => whole.withInput("more", "x")).toThrow(/only one input/);
  });

  it("expands ~ and keeps the rest of a path as data", () => {
    expect(String(pathWord("~/my $x"))).toBe(`"$HOME"/'my $x'`);
    expect(String(pathWord("/srv/~"))).toBe("'/srv/~'");
  });

  it("is the only thing execSSH accepts", async () => {
    await expect(execSSH("echo ok" as never)).rejects.toThrow(/sh template/);
    await expect(execSSH({ toString: () => "echo ok" } as never)).rejects.toThrow(/sh template/);
    expect(ShellCommand.is(userCommandLine("echo ok"))).toBe(true);
  });
});

/**
 * Every command must come from the sh template. The compiler and execSSH
 * refuse plain strings; this catches the ways around them in new code.
 */
describe("command building in the sources", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && !f.includes("__tests__"))
    .map((f) => ({ name: relative(root, join(root, f)).split(sep).join("/"), text: readFileSync(join(root, f), "utf8") }));

  const RULES: Array<[what: string, pattern: RegExp, allowed: string[]]> = [
    ["runs a caller's command line", /\buserCommandLine\b/, ["utils/shell.ts", "tools/nodeExec.ts"]],
    ["opens its own SSH connection", /(?:from|import|require)\s*\(?\s*["']ssh2/, ["utils/ssh-api.ts", "utils/ssh-client.ts"]],
    ["starts a local program", /child_process/, []],
    ["calls sh as a function, not as a template tag", /(?:^|[=(,;:?&|{}[]|\breturn|=>)\s*sh(?:\(|\.(?:call|apply|bind)\b)|\bReflect\.apply\(sh\b/m, ["utils/shell.ts"]],
    ["casts to a command type", /\bas\s+(?:unknown\s+as\s+)?(?:any|never|ShellCommand|TemplateStringsArray|new\b)|:\s*any\b|=>\s*ShellCommand\b(?!\[)/, ["utils/shell.ts", "manifest.ts"]],
    // A value after these is a program of its own, which quoting does not protect.
    ["passes a value as a program to another program", /\b(?:eval|(?:ba|da)?sh -c|bash -c|python3? -c|perl -n?e|awk|sed)(?: -[a-zA-Z]+)* +\$\{/, ["utils/snapshots.ts"]],
    ["turns the type checker off", /@ts-(?:ignore|nocheck|expect-error)/, []],
  ];

  it("finds the sources", () => {
    expect(files.length).toBeGreaterThan(80);
  });

  it.each(RULES)("no file %s", (_what, pattern, allowed) => {
    const found = files.filter((f) => pattern.test(f.text) && !allowed.includes(f.name)).map((f) => f.name);
    expect(found).toEqual([]);
  });
});
