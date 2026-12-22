/**
 * Build the site into one folder, or with --inline into one file.
 *   node site/build.mjs --out docs [--publish]
 *   node site/build.mjs --out page.html --inline
 * Needs the MCP server built first (npm ci && npm run build in mcp-server).
 * --publish refuses while a draft note is left on the page or in a README.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SENTENCE, SITE } from "./lib/content.mjs";
import { loadData } from "./lib/data.mjs";
import { makeParts, script } from "./lib/parts.mjs";
import { fonts, render } from "./page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const outAt = process.argv.indexOf("--out");
const out = outAt > 0 ? process.argv[outAt + 1] : "docs";
const inline = process.argv.includes("--inline");
const parts = makeParts(await loadData(root));
const { css, body } = render(parts);

if (process.argv.includes("--publish")) {
  const drafts = [["the page", body], ...["README.md", "mcp-server/README.md"].map((f) => [f, readFileSync(join(root, f), "utf8")])];
  const left = drafts.filter(([, text]) => /draft note/i.test(text)).map(([name]) => name);
  if (left.length) {
    console.error(`Not published: a draft note is still in ${left.join(" and ")}. Write the missing safety paragraph first.`);
    process.exit(1);
  }
}

const face = ([family, weight, file]) => {
  const src = inline ? `data:font/woff2;base64,${readFileSync(join(here, "fonts", `${file}.woff2`)).toString("base64")}` : `fonts/${file}.woff2`;
  return `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url(${src}) format("woff2")}`;
};
const icon = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M16 5l13 7.5v7L16 27 3 19.500v-7z" fill="#ffd52e" stroke="#232c66" stroke-width="2" stroke-linejoin="round"/><path d="M3 12.500L16 20l13-7.500M16 20v7" fill="none" stroke="#232c66" stroke-width="2" stroke-linejoin="round"/></svg>`);
const card = `${SITE}social.png`;
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Home Lab Developer Tools</title><meta name="description" content="${SENTENCE}"><link rel="canonical" href="${SITE}">
<meta property="og:type" content="website"><meta property="og:url" content="${SITE}"><meta property="og:title" content="Home Lab Developer Tools"><meta property="og:description" content="${SENTENCE}"><meta property="og:image" content="${card}"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="640"><meta property="og:image:alt" content="A small home server taken apart into its lid, fan, board, case and backup drive"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${icon}">
<script>try{const t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch{}</script>
<style>${fonts.map(face).join("")}${css}</style></head>
<body>${body}
<script>${script}</script></body></html>
`;
if (inline) writeFileSync(out, html);
else {
  mkdirSync(join(out, "fonts"), { recursive: true });
  for (const [, , file] of fonts) copyFileSync(join(here, "fonts", `${file}.woff2`), join(out, "fonts", `${file}.woff2`));
  copyFileSync(join(here, "social.png"), join(out, "social.png"));
  writeFileSync(join(out, "index.html"), html);
}
console.log(`Built the page: ${Math.round(html.length / 1024)} KB, ${parts.d.tools.length} tools, version ${parts.d.version}.`);
