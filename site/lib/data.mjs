/**
 * Everything the site states about the project, read from the project itself:
 * tools (with parameters and annotations) from the built server, skills and
 * rules from their files, the version from package.json, recordings from
 * mcp-server/demo. Nothing here is typed in by hand.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const frontmatter = (text) => {
  const block = /^(?:<!--[\s\S]*?-->\s*)?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const get = (key) => new RegExp(`^${key}:\\s*(.+)$`, "m").exec(block)?.[1].trim().replace(/^(["'])(.*)\1$/, "$2");
  const tools = [...(/^tools:\s*\r?\n((?:\s+- .+\r?\n?)+)/m.exec(block)?.[1] ?? "").matchAll(/- (\S+)/g)].map((m) => m[1]);
  return { get, tools };
};

export async function loadData(root) {
  const read = (p) => readFileSync(join(root, p), "utf8");
  const load = (p) => import(pathToFileURL(join(root, "mcp-server/dist", p)).href);
  const [{ TOOLS }, { TOOL_CATEGORIES, CATEGORY_ORDER }, { z }] = await Promise.all([
    load("tool-registry.js"),
    load("manifest.js"),
    import(pathToFileURL(join(root, "mcp-server/node_modules/zod/index.js")).href),
  ]);
  const tools = [];
  for (const [file, register] of Object.entries(TOOLS)) {
    register({
      registerTool: (name, { description, inputSchema, annotations }) => {
        const schema = z.toJSONSchema(z.object(inputSchema ?? {}), { io: "input", unrepresentable: "any" });
        const required = new Set(schema.required ?? []);
        const params = Object.entries(schema.properties ?? {}).map(([key, p]) => ({
          name: key,
          required: required.has(key),
          description: p.description ?? "",
          default: p.default,
          options: p.enum ?? p.items?.enum,
        }));
        const confirm = params.find((p) => p.name === "confirm");
        tools.push({
          name,
          short: name.replace("homelab_", ""),
          description,
          category: TOOL_CATEGORIES[file],
          params,
          readOnly: annotations?.readOnlyHint === true,
          /** "always", "sometimes" (only for part of what it does) or false */
          asks: confirm ? (confirm.required ? "always" : "sometimes") : false,
        });
      },
    });
  }
  const categories = CATEGORY_ORDER.map((name) => ({ name, tools: tools.filter((t) => t.category === name) }));
  const placed = categories.reduce((n, c) => n + c.tools.length, 0);
  if (placed !== tools.length) throw new Error(`${tools.length - placed} tools have no category`);

  const skills = readdirSync(join(root, "skills"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const fm = frontmatter(read(`skills/${d.name}/SKILL.md`));
      return { name: d.name, description: fm.get("description"), tools: fm.tools };
    });
  const rules = readdirSync(join(root, "rules"))
    .filter((f) => f.endsWith(".mdc"))
    .map((f) => {
      const fm = frontmatter(read(`rules/${f}`));
      return { name: f.replace(".mdc", ""), description: fm.get("description"), globs: fm.get("globs"), always: fm.get("alwaysApply") === "true" };
    });
  for (const x of [...skills, ...rules]) if (!x.description) throw new Error(`${x.name} has no description`);

  // The settings table in mcp-server/README.md is the one list of settings.
  const settings = [...read("mcp-server/README.md").matchAll(/^\| `(HOMELAB_\w+)` \| (.*?) \| (.*) \|\s*$/gm)].map((m) => ({
    name: m[1], default: m[2].replace(/`/g, ""), description: m[3],
  }));
  const pkg = JSON.parse(read("mcp-server/package.json"));
  const recordings = JSON.parse(read("mcp-server/demo/recordings.json"));
  return { version: pkg.version, node: pkg.engines.node.replace(">=", ""), tools, categories, skills, rules, settings, recordings };
}
