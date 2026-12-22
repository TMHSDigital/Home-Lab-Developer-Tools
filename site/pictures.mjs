/**
 * The README pictures, drawn from the same parts as the site and from the
 * recordings:  node site/pictures.mjs           writes assets/readme/*.svg
 *              node site/pictures.mjs --check   fails if they are out of date
 * Lettering is stored as outlines (lib/glyphs.json), because a picture in a
 * README cannot load a font.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APART, box, caseTray, circuitBoard, connectionInner, cooler, disc, drive, explodedInner, iso, laptop, lid, line, n, onLeft, poly, router, server } from "./lib/art.mjs";
import { dark, light } from "./lib/palette.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../assets/readme");
const FONTS = JSON.parse(readFileSync(join(here, "lib/glyphs.json"), "utf8"));
const recordings = JSON.parse(readFileSync(join(here, "../mcp-server/demo/recordings.json"), "utf8"));

/** A yellow cover by day, dark blue at night. */
const coverLight = { ...light, paper: "#ffd52e", a: "#ffffff", b: "#fff4c4", c: "#f3dd8a", d: "#7480bd", e: "#4e5a9e", spot: "#4a59ad", rule: "#232c66", edge: "#ffd52e" };
const coverDark = { ...dark, paper: "#191e3d", rule: "#7883c4", edge: "#7883c4" };

/* ------------------------------------------------------------ lettering */
function lettering() {
  const used = new Map();
  const width = (text, size, font = "body") => [...text].reduce((w, c) => w + (FONTS[font].glyphs[c]?.[0] ?? 0), 0) * (size / FONTS[font].upem);
  const text = (str, x, y, size, { font = "body", cls = "t", anchor = "start" } = {}) => {
    const f = FONTS[font], k = size / f.upem;
    let at = 0;
    const glyphs = [...str].map((c) => {
      const g = f.glyphs[c];
      if (!g) throw new Error(`No outline for "${c}" in "${str}"`);
      const id = `${font[0]}${font[3]}${c.charCodeAt(0)}`;
      if (g[1]) used.set(id, g[1]);
      const use = g[1] ? `<use href="#${id}" x="${at}"/>` : "";
      at += g[0];
      return use;
    }).join("");
    const left = anchor === "middle" ? x - (at * k) / 2 : anchor === "end" ? x - at * k : x;
    return `<g class="${cls}" transform="translate(${n(left)} ${n(y)}) scale(${k.toFixed(5)} -${k.toFixed(5)})">${glyphs}</g>`;
  };
  const wrap = (str, size, max, font) => {
    const lines = [""];
    for (const word of str.split(" ")) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (lines.at(-1) && width(next, size, font) > max) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    return lines;
  };
  const defs = () => `<defs>${[...used].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join("")}</defs>`;
  return { text, width, wrap, defs };
}

const style = (p) =>
  `.i-top,.i-left,.i-right,.i-open,.i-ring,.i-fan,.i-hub,.i-label,.i-screen{stroke:${p.ink};stroke-width:1;stroke-linejoin:round}.i-top,.i-ring,.i-hub,.i-label,.i-fan{fill:${p.a}}.i-left{fill:${p.b}}.i-right{fill:${p.c}}.i-pcb .i-top{fill:${p.spot}}.i-dark .i-top{fill:${p.d}}.i-dark .i-left,.i-dark .i-right{fill:${p.e}}.i-open{fill:${p.hole}}.i-screen{fill:${p.c}}.i-text{stroke:${p.ink};stroke-width:2;fill:none}.i-key{stroke:${p.a};stroke-width:.7}.i-guide{stroke:${p.ink};stroke-width:1;stroke-dasharray:6 5;fill:none}.i-lead,.i-blade{fill:none;stroke:${p.ink};stroke-width:1.1}.i-lead{stroke-width:4;stroke-linecap:round}.led{fill:${light.spot};stroke:${p.ink};stroke-width:.8}.yellow .i-top{fill:${light.spot}}.yellow .i-left{fill:#f0c21d}.yellow .i-right{fill:#dcae0c}.yellow path{stroke:#232c66}.tube{fill:none;stroke:${p.ink};stroke-width:11;stroke-linejoin:round}.bar{fill:none;stroke:${p.c};stroke-width:9;stroke-linejoin:round}.t{fill:${p.text}}.h{fill:${p.ink}}.s{fill:${p.soft}}.w{fill:${p.paper}}.k{fill:#20264a}.num{fill:${p.paper};stroke:${p.ink};stroke-width:1.5}.line{stroke:${p.ink};fill:none;stroke-width:1.5}`;
const svg = (w, h, p, L, inner, { extra = "", title } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><title>${title}</title><style>${style(p)}${extra}</style>${L.defs()}${inner}</svg>\n`;
const place = (inner, x, y, s = 1) => `<g transform="translate(${n(x)} ${n(y)}) scale(${s})">${inner}</g>`;
/** The box a drawing fills, from its own coordinates (absolute M, L and C, and ellipses). */
function bounds(inner) {
  const xs = [], ys = [];
  for (const [, d] of inner.matchAll(/ d="([^"]+)"/g)) (d.match(/-?[\d.]+/g) ?? []).forEach((v, i) => (i % 2 ? ys : xs).push(+v));
  for (const [, x, y, rx, ry] of inner.matchAll(/cx="(\S+)" cy="(\S+)" rx="(\S+)" ry="(\S+)"/g)) { xs.push(+x - rx, +x + +rx); ys.push(+y - ry, +y + +ry); }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
/** Draw it at scale s, centered on x, with its middle ("mid") or its lowest point ("base") at y. */
const put = (inner, x, y, s, at = "mid", box = bounds(inner)) => place(inner, x - ((box[0] + box[2]) / 2) * s, y - (at === "base" ? box[3] : (box[1] + box[3]) / 2) * s, s);
/** The largest scale at which it fits. */
const fit = (inner, w, h, box = bounds(inner)) => Math.min(w / (box[2] - box[0]), h / (box[3] - box[1]));
const sheet = (w, h, p, stroke = p.ink) => `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="5" fill="${p.paper}" stroke="${stroke}" stroke-width="2"/>`;

/* ----------------------------------------------------------------- hero */
const STACK = { tray: 0, board: 72, cooler: 138, lid: 236 };
/** Where each callout touches the drawing, which side its label is on, and its height. */
const CALLOUTS = [
  ["Lid", [168, 20, STACK.lid + 8], 1, 92],
  ["Fan", [96, 49, STACK.cooler + 21], 1, 176],
  ["Board", [5, 62, STACK.board + 3], -1, 188],
  ["Case", [-4, 118, 24], -1, 306],
  ["Backup drive", [300, 60, 16], 1, 350],
];
function hero(p) {
  const L = lettering(), w = 1000, h = 440, art = explodedInner(STACK), box = bounds(art), s = fit(art, 700, h - 44);
  const cx = w / 2 + 4, dx = cx - ((box[0] + box[2]) / 2) * s, dy = h / 2 - ((box[1] + box[3]) / 2) * s;
  const tags = CALLOUTS.map(([name, at, side, y], i) => {
    const [px, py] = iso(...at).map((v, k) => v * s + (k ? dy : dx)), size = 24, tw = L.width(name, size, "head");
    const x = side > 0 ? 752 : 248, dot = side > 0 ? x + 17 : x - 17, tx = side > 0 ? x + 46 : x - 46 - tw;
    return `<path d="M${n(px)} ${n(py)}L${side > 0 ? x - 44 : x + 44} ${y}H${x}" class="line"/><circle cx="${n(px)}" cy="${n(py)}" r="3.4" fill="${p.ink}"/><circle cx="${dot}" cy="${y}" r="17" class="num"/>${L.text(String(i + 1), dot, y + 6.5, 19, { font: "head", cls: "h", anchor: "middle" })}${L.text(name, tx, y + 8, size, { font: "head", cls: "h" })}`;
  });
  return svg(w, h, p, L, sheet(w, h, p, p.edge) + place(art, dx, dy, s) + tags.join(""), { title: "A small home server taken apart" });
}
function heroPhone(p) {
  const L = lettering(), art = explodedInner(STACK);
  return svg(480, 440, p, L, sheet(480, 440, p, p.edge) + put(art, 240, 220, fit(art, 430, 390)), { title: "A small home server taken apart" });
}

/* ----------------------------------------------------------------- demo */
const job = recordings.jobs.find((j) => j.id === "unhealthy");
const DEMO = [
  ["List the containers.", "recipes Up 6 days (unhealthy)"],
  ["Look at the one that is failing.", "GET /health: 503 database unavailable"],
  ["Read its log.", "giving up on the database; restart recipes to try again"],
  ["Preview the fix. Nothing has run yet.", "docker restart -- 'recipes'"],
  ["Run it.", "recipes Up 2 seconds (healthy)"],
];
const flat = (s) => s.replace(/\s+/g, " ");
DEMO.forEach(([, line], i) => { if (!flat(job.steps[i].result).includes(line)) throw new Error(`Demo step ${i + 1}: "${line}" is not in the recording`); });
export const ANSWER = "The database had restarted, and the recipes container gave up trying to reconnect. It is healthy again.";

/** Times in seconds: the first result is there from the start, the rest arrive in turn, then the whole sheet rests. */
const LOOP = 23, STEP_AT = [0, 2.8, 5.6, 8.8, 12.2], END_AT = 14.4;
function demo(p, phone, still) {
  const L = lettering(), w = phone ? 360 : 838, pad = phone ? 16 : 32, col = phone ? w - pad * 2 : 566;
  let y = 0;
  const parts = [];
  const show = (inner, i) => `<g class="on on${i}">${inner}</g>`;
  parts.push(`<path d="M1 6a5 5 0 0 1 5-5H${w - 6}a5 5 0 0 1 5 5V44H1Z" fill="${p.ink}"/>`, L.text(`Simulated Pi, version ${recordings.version}`, pad, 28.5, 15.5, { font: "bold", cls: "w" }));
  y = 44 + (phone ? 38 : 46);
  const qs = phone ? 21 : 25;
  for (const l of L.wrap(job.question, qs, col, "head")) { parts.push(L.text(l, pad, y, qs, { font: "head", cls: "h" })); y += qs * 1.3; }
  y += phone ? 2 : 4;
  DEMO.forEach(([why, result], i) => {
    const step = job.steps[i], tool = step.tool.replace("homelab_", ""), head = [], bits = [];
    const ls = phone ? 15.5 : 16.5, ms = phone ? 13.2 : 14.8, x = pad + (phone ? 26 : 32);
    head.push(L.text(String(i + 1), pad + 2, y + 17, 20, { font: "head", cls: "h" }), L.text(why, x, y + 16, ls, { font: "bold" }));
    const call = "confirm" in step.args ? `${tool} confirm: ${step.args.confirm}` : tool;
    if (phone) { y += 19; head.push(L.text(call, x, y + 15, 13, { font: "mono", cls: "s" })); }
    else head.push(L.text(call, pad + col, y + 16, 13.2, { font: "mono", cls: "s", anchor: "end" }));
    y += 25;
    const lines = L.wrap(result, ms, pad + col - x - 24, "mono"), bh = lines.length * ms * 1.45 + 11;
    const last = i === DEMO.length - 1;
    bits.push(`<rect x="${x}" y="${n(y)}" width="${pad + col - x}" height="${n(bh)}" fill="${p.mark}"/><rect x="${x}" y="${n(y)}" width="4" height="${n(bh)}" fill="${light.spot}"/>`);
    lines.forEach((l, k) => bits.push(L.text(l, x + 15, y + 5 + ms * (1.12 + k * 1.45), ms, { font: "mono", cls: last ? "h" : "t" })));
    y += bh + (phone ? 14 : 15);
    parts.push(`<g class="wait wait${i}">${head.join("")}</g>`, show(bits.join(""), i));
  });
  const as = phone ? 15.5 : 17, bits = [];
  y += 4;
  bits.push(`<path d="M${pad} ${n(y)}H${pad + col}" class="line"/>`);
  y += as * 1.65;
  for (const l of L.wrap(ANSWER, as, col, "body")) { bits.push(L.text(l, pad, y, as)); y += as * 1.45; }
  parts.push(show(bits.join(""), 5));
  const h = Math.round(y + (phone ? 8 : 12));
  if (!phone) {
    // the server beside the steps, with its state on a tag
    const [cx, cy] = iso(50, 64, 20), mx = 718, my = 268, s = 0.98;
    const tag = (cls, label, fill, text) => { const tw = L.width(label, 18, "bold") + 34; return `<g class="${cls}"><path d="M${mx} ${my + 82}V${my + 112}" class="line"/><rect x="${n(mx - tw / 2)}" y="${my + 112}" width="${n(tw)}" height="36" rx="3" fill="${fill}" stroke="${p.ink}" stroke-width="1.5"/>${L.text(label, mx, my + 136, 18, { font: "bold", cls: text, anchor: "middle" })}</g>`; };
    parts.push(place(server(), mx - cx * s, my - cy * s, s), tag("bad", "unhealthy", light.spot, "k"), tag("good", "healthy", p.paper, "h"));
  }
  const pct = (t) => `${n((t / LOOP) * 100)}%`;
  const fade = (name, at) => `@keyframes ${name}{0%,${pct(at)}{opacity:0}${pct(at + 0.5)},${pct(LOOP - 0.9)}{opacity:1}100%{opacity:0}}`;
  const wake = (i, at) => `@keyframes w${i}{0%,${pct(at - 0.4)}{opacity:.5}${pct(at)},${pct(LOOP - 0.9)}{opacity:1}100%{opacity:.5}}.wait${i}{animation:w${i} ${LOOP}s linear infinite}`;
  const moving = STEP_AT.map((t, i) => (i ? wake(i, t) : "")).join("") + [...STEP_AT, END_AT].map((t, i) => !i ? "" : `${fade(`s${i}`, t)}.on${i}{animation:s${i} ${LOOP}s linear infinite}`).join("") +
    `@keyframes bad{0%,${pct(STEP_AT[4])}{opacity:1}${pct(STEP_AT[4] + 0.5)},${pct(LOOP - 0.9)}{opacity:0}100%{opacity:1}}.bad{animation:bad ${LOOP}s linear infinite}${fade("good", STEP_AT[4])}.good{animation:good ${LOOP}s linear infinite}`;
  const extra = `.bad{opacity:0}${still ? "" : `@media(prefers-reduced-motion:no-preference){${moving}}`}`;
  return svg(w, h, p, L, sheet(w, h, p) + parts.join(""), { extra, title: "A repair on a simulated Pi" });
}

/* -------------------------------------------------------- three choices */
const CHOICES = {
  owner: ["1", ["I run a home lab", "and use an AI assistant"], server],
  developer: ["2", ["I know Cursor,", "Claude Code and MCP"], laptop],
  new: ["3", ["I am new", "to home labs"], circuitBoard],
};
const card = (p, x, y, w, h) => `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" rx="5" fill="${p.paper}" stroke="${p.ink}" stroke-width="2"/>`;
/** Three across, each inside a 274-pixel picture so the gaps come out even. */
function choice(p, id) {
  const L = lettering(), i = Object.keys(CHOICES).indexOf(id), x = i * 5, w = 264, h = 226, mid = x + w / 2, [num, words, draw] = CHOICES[id], art = draw();
  return svg(274, h + 6, p, L, card(p, x, 0, w, h) + `<path d="M${x + 2} 152H${x + w - 2}V${h - 6}a4 4 0 0 1-4 4H${x + 6}a4 4 0 0 1-4-4Z" fill="${p.wash}"/><path d="M${x + 1} 151H${x + w - 1}" class="line"/>` + put(art, mid + 8, 77, fit(art, 186, 118)) +
    L.text(num, x + 18, 35, 26, { font: "head", cls: "h" }) + words.map((t, k) => L.text(t, mid, 183 + k * 24, 17.5, { font: "head", cls: "h", anchor: "middle" })).join(""), { title: words.join(" ") });
}
function choicePhone(p, id) {
  const L = lettering(), w = 358, h = 126, [num, words, draw] = CHOICES[id], art = draw();
  return svg(w, h + 6, p, L, card(p, 0, 0, w, h) + `<path d="M130 2H${w - 6}a4 4 0 0 1 4 4V${h - 6}a4 4 0 0 1-4 4H130Z" fill="${p.wash}"/><path d="M130 1V${h - 1}" class="line"/>` + put(art, 67, h / 2 + 4, fit(art, 108, 84)) +
    L.text(num, 146, 38, 24, { font: "head", cls: "h" }) + words.map((t, k) => L.text(t, 146, 70 + k * 23, 15.4, { font: "head", cls: "h" })).join(""), { title: words.join(" ") });
}

/* --------------------------------------------------------- how it works */
function how(p, phone) {
  const L = lettering();
  if (phone) {
    const label = (x, y, a, b, anchor) => L.text(a, x, y, 18, { font: "head", cls: "h", anchor }) + b.map((t, i) => L.text(t, x, y + 23 + i * 19, 14.5, { anchor })).join("");
    return svg(360, 372, p, L, sheet(360, 372, p) + put(connectionInner(), 180, 206, 0.58) + label(18, 34, "Your computer", ["The assistant, the MCP", "server and your SSH key"]) + label(342, 326, "Your home server", ["Reached over SSH"], "end"), { title: "How it works" });
  }
  const label = (x, y, a, b, anchor) => L.text(a, x, y, 20, { font: "head", cls: "h", anchor }) + b.map((t, i) => L.text(t, x, y + 25 + i * 21, 16, { anchor })).join("");
  return svg(838, 330, p, L, sheet(838, 330, p) + place(connectionInner(), 180, 104, 0.88) + label(30, 244, "Your computer", ["The assistant, the MCP", "server and your SSH key"]) + label(612, 236, "Your home server", ["Reached over SSH"]) + L.text("Your router", 326, 58, 16, { anchor: "middle", cls: "s" }), { title: "How it works" });
}

/* -------------------------------------------------------- what it covers */
const crate = (x, y, z, cls = "i-case") => box(x, y, z, 54, 54, 40, cls) + [10, 20, 30, 40].map((k) => line([x + k, y + 54, z + 6], [x + k, y + 54, z + 34], "i-blade") + line([x + 54, y + k, z + 6], [x + 54, y + k, z + 34], "i-blade")).join("");
const screenArt = () => box(0, 0, 0, 34, 70, 5, "i-case") + box(12, 26, 5, 8, 18, 14, "i-dark") + box(12, -20, 18, 7, 110, 76, "i-case") +
  poly([[19, -13, 25], [19, 83, 25], [19, 83, 87], [19, -13, 87]], "i-screen") + `<path d="M${[[83, 40], [66, 52], [52, 45], [36, 66], [20, 58], [2, 78], [-10, 74]].map(([y, z]) => iso(19, y, z).map(n).join(" ")).join("L")}" class="i-text"/>`;
/** A thick round bar through the given points, outlined like everything else. */
const tube = (pts, cls = "bar") => { const d = `M${pts.map((q) => iso(...q).map(n).join(" ")).join("L")}`; return `<path d="${d}" class="tube"/><path d="${d}" class="${cls}"/>`; };
const padlock = (cls = "i-case") => {
  const arc = Array.from({ length: 13 }, (_, i) => { const a = (i * Math.PI) / 12; return [35 - 21 * Math.cos(a), 14, 74 + 21 * Math.sin(a)]; });
  return tube([[14, 14, 50], ...arc, [56, 14, 50]]) + box(0, 0, 0, 70, 28, 56, cls) + poly([[30, 28, 32], [35, 28, 38], [40, 28, 32], [38, 28, 26], [41, 28, 14], [29, 28, 14], [32, 28, 26]], "i-open");
};
const toolbox = () => box(0, 0, 0, 110, 50, 34, "i-case") + box(-3, -3, 34, 116, 56, 12, "yellow") + tube([[32, 25, 46], [32, 25, 62], [78, 25, 62], [78, 25, 46]]) + onLeft(22, 53, 26, 10, 14, "i-label") + onLeft(78, 53, 26, 10, 14, "i-label");
const stacked = ([a, b, c, d]) => [a, b - 26, c, d];
const COVERS = [
  ["Containers", () => crate(0, 60, 0) + crate(60, 0, 0) + crate(60, 60, 0) + crate(34, 34, 40)],
  ["Backups", () => drive() + `<g transform="translate(0 -26)">${drive()}</g>`, stacked(bounds(drive()))],
  ["Monitoring", screenArt],
  ["Ad blocking", router],
  ["Certificates", () => padlock()],
  ["Raspberry Pi", circuitBoard],
];
function covers(p, phone) {
  const L = lettering(), cols = phone ? 3 : 6, rows = 6 / cols, w = phone ? 480 : 838, row = 172, h = rows * row + 6, cw = (w - 24) / cols;
  const cells = COVERS.map(([name, draw, box], i) => {
    const x = 12 + cw * ((i % cols) + 0.5), base = 118 + Math.floor(i / cols) * row, art = draw();
    return put(art, x, base, fit(art, cw - 24, 88, box), "base", box) + L.text(name, x, base + 36, phone ? 18 : 17, { font: "head", cls: "h", anchor: "middle" });
  });
  const shelves = Array.from({ length: rows }, (_, r) => `<rect x="22" y="${118 + r * row}" width="${w - 44}" height="5" fill="${p.ink}"/>`).join("");
  return svg(w, h, p, L, sheet(w, h, p) + shelves + cells.join(""), { title: "What it takes care of" });
}

/* ------------------------------------------------- small section drawings */
const SMALL = {
  install: () => caseTray() + circuitBoard(52) + lid(136),
  safety: () => padlock("yellow"),
  repository: () => crate(0, 60, 0) + crate(60, 60, 0) + crate(34, 60, 40, "yellow"),
  contributing: toolbox,
};
const small = (p, id) => { const art = SMALL[id](); return svg(120, 92, p, lettering(), put(art, 60, 46, fit(art, 112, 84)), { title: id }); };

/* -------------------------------------------------------- social preview */
export function social() {
  const L = lettering(), p = coverLight, w = 1280, h = 640;
  const words = L.wrap("Lets your AI assistant check and repair your home server over SSH", 31, 520, "body");
  return svg(w, h, p, L, `<rect width="${w}" height="${h}" fill="${p.paper}"/>` + put(explodedInner({ ...APART, board: 80, cooler: 156, lid: 268 }), 936, 320, 1.16) +
    ["Home Lab", "Developer", "Tools"].map((t, i) => L.text(t, 72, 170 + i * 88, 82, { font: "head", cls: "h" })).join("") + `<path d="M72 392H190" stroke="${p.ink}" stroke-width="7"/>` + words.map((t, i) => L.text(t, 72, 452 + i * 43, 31, { cls: "h" })).join(""), { title: "Home Lab Developer Tools" });
}

const files = {};
for (const [mode, p, cover] of [["light", light, coverLight], ["dark", dark, coverDark]]) {
  files[`hero-${mode}`] = hero(cover);
  files[`hero-phone-${mode}`] = heroPhone(cover);
  for (const phone of [false, true]) {
    const s = phone ? "-phone" : "";
    files[`demo${s}-${mode}`] = demo(p, phone, false);
    files[`demo-still${s}-${mode}`] = demo(p, phone, true);
    files[`how${s}-${mode}`] = how(p, phone);
    files[`covers${s}-${mode}`] = covers(p, phone);
  }
  for (const id of Object.keys(CHOICES)) {
    files[`choice-${id}-${mode}`] = choice(p, id);
    files[`choice-${id}-phone-${mode}`] = choicePhone(p, id);
  }
  for (const id of Object.keys(SMALL)) files[`${id}-${mode}`] = small(p, id);
}
if (process.argv.includes("--social")) process.stdout.write(social());
else if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([f, s]) => { try { return readFileSync(join(out, `${f}.svg`), "utf8").replace(/\r\n/g, "\n") !== s; } catch { return true; } }).map(([f]) => f);
  if (stale.length) { console.error(`Out of date: ${stale.join(", ")}. Run node site/pictures.mjs.`); process.exit(1); }
  console.log(`${Object.keys(files).length} pictures match.`);
} else {
  mkdirSync(out, { recursive: true });
  for (const [f, s] of Object.entries(files)) writeFileSync(join(out, `${f}.svg`), s);
  console.log(`Wrote ${Object.keys(files).length} pictures, ${Math.round(Object.values(files).join("").length / 1024)} KB in all.`);
}
