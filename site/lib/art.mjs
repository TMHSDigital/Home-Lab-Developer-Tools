/**
 * Original drawings in isometric view, built from measurements in half
 * millimeters. Colors come from CSS classes, so the page and the README
 * pictures can each paint them. No maker's logo or name appears.
 */
export const n = (v) => Math.round(v * 10) / 10;
const C = Math.cos(Math.PI / 6), SN = 0.5;
export const iso = (x, y, z) => [(x - y) * C, (x + y) * SN - z];
export const poly = (pts, cls) => `<path d="M${pts.map(([x, y, z]) => iso(x, y, z).map(n).join(" ")).join("L")}Z" class="${cls}"/>`;
export const line = (a, b, cls) => `<path d="M${iso(...a).map(n).join(" ")}L${iso(...b).map(n).join(" ")}" class="${cls}"/>`;
/** A box: top, the face toward the lower left (y+), the face toward the lower right (x+). */
export const box = (x, y, z, w, d, h, cls = "") =>
  `<g class="i-box ${cls}">` +
  poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], "i-left") +
  poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], "i-right") +
  poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], "i-top") + "</g>";
export const disc = (x, y, z, r, cls) => { const [a, b] = iso(x, y, z); return `<ellipse cx="${n(a)}" cy="${n(b)}" rx="${n(r * 1.2247)}" ry="${n(r * 0.7071)}" class="${cls}"/>`; };
/** An outline drawn on the right-hand (x+) face. */
export const onRight = (x, y, z, d, h, cls) => poly([[x, y, z], [x, y + d, z], [x, y + d, z + h], [x, y, z + h]], cls);
export const onLeft = (x, y, z, w, h, cls) => poly([[x, y, z], [x + w, y, z], [x + w, y, z + h], [x, y, z + h]], cls);

const W = 170, D = 112, wall = 5;
const corner = [[7, 7], [123, 7], [7, 105], [123, 105]];

/** The parts of the server, each drawn at height z. */
export const caseTray = (z = 0) =>
    box(-8, -8, z, W + 16, D + 16, 6, "i-case") +
    box(-8, -8, z + 6, W + 16, wall, 34, "i-case") + box(-8, -3, z + 6, wall, D + 6, 34, "i-case") +
    box(W + 3, -3, z + 6, wall, D + 6, 6, "i-case") + box(-8, D + 3, z + 6, W + 16, wall, 34, "i-case") +
    onLeft(8, D + 8, z + 16, 20, 12, "i-open") + onLeft(40, D + 8, z + 16, 15, 10, "i-open") + onLeft(67, D + 8, z + 16, 15, 10, "i-open") +
    [0, 1, 2, 3, 4, 5].map((i) => onLeft(104 + i * 9, D + 8, z + 12, 4, 20, "i-open")).join("");
export const circuitBoard = (b = 0) =>
    box(0, 0, b, W, D, 3, "i-pcb") + corner.map(([x, y]) => disc(x, y, b + 3, 4.5, "i-ring") + disc(x, y, b + 3, 2.4, "i-open")).join("") +
    box(14, 2, b + 3, 102, 10, 5, "i-dark") + Array.from({ length: 20 }, (_, i) => box(16 + i * 5, 4, b + 8, 1.6, 1.6, 7, "i-metal") + box(16 + i * 5, 8.4, b + 8, 1.6, 1.6, 7, "i-metal")).join("") +
    box(13, 18, b + 3, 20, 24, 4, "i-metal") + box(60, 18, b + 3, 30, 14, 3, "i-dark") + box(119, 16, b + 3, 9, 6, 7, "i-light") +
    box(138, 4, b + 3, 36, 26, 31, "i-metal") + onRight(174, 7, b + 8, 20, 9, "i-open") + onRight(174, 7, b + 21, 20, 9, "i-open") +
    box(50, 36, b + 3, 34, 34, 4, "i-dark") + box(53, 39, b + 7, 28, 28, 2, "i-metal") +
    box(100, 46, b + 3, 25, 25, 3, "i-dark") +
    box(138, 40, b + 3, 36, 26, 31, "i-metal") + onRight(174, 43, b + 8, 20, 9, "i-open") + onRight(174, 43, b + 21, 20, 9, "i-open") +
    box(94, 84, b + 3, 5, 25, 10, "i-light") + box(105, 84, b + 3, 5, 25, 10, "i-light") +
    box(132, 77, b + 3, 42, 32, 27, "i-metal") + onRight(174, 82, b + 8, 22, 17, "i-open") +
    box(15, 98, b + 3, 18, 16, 7, "i-metal") + onLeft(18, 114, b + 5, 12, 3.4, "i-open") +
    box(45, 98, b + 3, 13, 16, 7, "i-metal") + onLeft(47, 114, b + 5, 9, 3.4, "i-open") + box(72, 98, b + 3, 13, 16, 7, "i-metal") + onLeft(74, 114, b + 5, 9, 3.4, "i-open");
export const cooler = (c = 0) =>
    box(12, 16, c, 112, 66, 4, "i-metal") + Array.from({ length: 9 }, (_, i) => box(14, 19 + i * 7, c + 4, 50, 3, 18, "i-metal")).join("") +
    box(70, 20, c + 4, 52, 58, 16, "i-dark") + disc(96, 49, c + 20, 24, "i-fan") + disc(96, 49, c + 20, 8, "i-hub") +
    Array.from({ length: 7 }, (_, i) => { const a = (i * 2 * Math.PI) / 7; const p = (r, t) => [96 + r * Math.cos(t), 49 + r * Math.sin(t), c + 20]; return line(p(8, a), p(23, a + 0.55), "i-blade"); }).join("");
export const lid = (l = 0) =>
    box(-8, -8, l, W + 16, D + 16, 8, "i-case") + Array.from({ length: 9 }, (_, i) => poly([[40 + i * 9, 22, l + 8], [44 + i * 9, 22, l + 8], [44 + i * 9, 82, l + 8], [40 + i * 9, 82, l + 8]], "i-open")).join("");
export const drive = () => box(212, 44, 2, 100, 70, 14, "i-case") + poly([[222, 54, 16], [278, 54, 16], [278, 88, 16], [222, 88, 16]], "i-label") + disc(300, 104, 16, 2.6, "led led-ok");

export const APART = { tray: 0, board: 95, cooler: 190, lid: 325 };

/** Everything taken apart, with the backup drive on its lead. */
export function explodedInner(Z = APART) {
  const guides = [[-8, -8], [W + 8, -8], [-8, D + 8], [W + 8, D + 8]].map(([x, y]) => line([x, y, 6], [x, y, Z.lid], "i-guide")).join("");
  const [x1, y1] = iso(174, 17, Z.board + 12), [x2, y2] = iso(214, 86, 9);
  const lead = `<path d="M${n(x1)} ${n(y1)}C${n(x1 + 70)} ${n(y1 + 45)} ${n(x2 - 60)} ${n(y2 - 60)} ${n(x2 + 4)} ${n(y2 + 2)}" class="i-lead"/>`;
  return guides + caseTray(Z.tray) + circuitBoard(Z.board) + lead + drive() + cooler(Z.cooler) + lid(Z.lid);
}

export function exploded({ id = "exploded", title, callouts = [], Z = APART, view = "-165 -365 470 600" }) {
  const at = { lid: [120, 60, Z.lid + 8], cooler: [96, 49, Z.cooler + 21], cpu: [67, 53, Z.board + 9], memory: [75, 25, Z.board + 6], network: [174, 93, Z.board + 17], usb: [156, 17, Z.board + 34], power: [24, 114, Z.board + 7], drive: [262, 80, 16], tray: [40, D + 8, 26], storage: [0, 60, Z.board + 3] };
  const tags = callouts.map(([num, id2, tx, ty]) => {
    const [ax, ay] = iso(...at[id2]);
    return `<g class="i-callout"><path d="M${n(ax)} ${n(ay)}L${tx} ${ty}" class="i-leader"/><circle cx="${n(ax)}" cy="${n(ay)}" r="2.4" class="i-leader-dot"/><circle cx="${tx}" cy="${ty}" r="13" class="i-tag"/><text x="${tx}" y="${ty + 5}" text-anchor="middle">${num}</text></g>`;
  }).join("");
  return `<svg class="exploded" viewBox="${view}" role="img" aria-labelledby="${id}-t"><title id="${id}-t">${title}</title>${explodedInner(Z)}${tags}</svg>`;
}

export const laptop = () =>
    box(0, 0, 0, 90, 130, 5, "i-case") + poly([[10, 12, 5], [58, 12, 5], [58, 118, 5], [10, 118, 5]], "i-open") + poly([[64, 44, 5], [84, 44, 5], [84, 86, 5], [64, 86, 5]], "i-label") +
    Array.from({ length: 4 }, (_, i) => line([10 + i * 12, 12, 5], [10 + i * 12, 118, 5], "i-key")).join("") + Array.from({ length: 9 }, (_, i) => line([10, 12 + i * 11.8, 5], [58, 12 + i * 11.8, 5], "i-key")).join("") +
    poly([[0, 0, 5], [0, 130, 5], [-14, 130, 92], [-14, 0, 92]], "i-top") + poly([[-1.5, 7, 13], [-1.5, 123, 13], [-13, 123, 86], [-13, 7, 86]], "i-screen") +
    [[16, 60], [24, 96], [32, 78], [40, 40]].map(([z, w]) => { const y0 = 116; const xz = (h) => [-13 + ((86 - h) / 73) * 11.5, h]; const [x, h] = xz(86 - z); return line([x, y0, h], [x, y0 - w, h], "i-text"); }).join("");
export const router = () => box(150, -70, 0, 70, 60, 12, "i-case") + [158, 176, 194].map((x) => onLeft(x, -10, 3, 10, 6, "i-open")).join("") + [160, 210].map((x) => box(x, -68, 12, 4, 4, 46, "i-dark")).join("") + disc(172, -24, 12, 2, "led led-ok") + disc(182, -24, 12, 2, "led led-ok");
/** The closed server, ports toward us: two USB pairs, then the network. */
export const server = (sx = 0, sy = 0) => {
  const f = sy + 128;
  return (
    box(sx, sy, 0, 100, 128, 40, "i-case") + [10, 38].map((x) => onLeft(sx + x, f, 6, 22, 9, "i-open") + onLeft(sx + x, f, 19, 22, 9, "i-open")).join("") + onLeft(sx + 68, f, 6, 22, 18, "i-open") +
    Array.from({ length: 9 }, (_, i) => poly([[sx + 24 + i * 6, sy + 30, 40], [sx + 27 + i * 6, sy + 30, 40], [sx + 27 + i * 6, sy + 98, 40], [sx + 24 + i * 6, sy + 98, 40]], "i-open")).join("") + disc(sx + 90, sy + 114, 40, 3, "led led-ok")
  );
};

/** Your computer, the router and the server: what is connected to what. */
export function connectionInner() {
  const sx = 308, sy = -118, f = sy + 128;
  const p = (x, y, z) => iso(x, y, z).map(n).join(" ");
  const lead1 = `<path d="M${p(30, 2, 3)}C80 -20 96 120 ${p(163, -10, 6)}" class="i-lead"/>`;
  const lead2 = `<path d="M${p(199, -10, 6)}C180 160 270 262 ${p(sx + 79, f, 13)}" class="i-lead"/>`;
  return lead1 + router() + server(sx, sy) + lead2 + laptop();
}
export const connection = ({ id = "connection", title }) =>
  `<svg class="connection" viewBox="-125 -105 595 345" role="img" aria-labelledby="${id}-t"><title id="${id}-t">${title}</title>${connectionInner()}</svg>`;
