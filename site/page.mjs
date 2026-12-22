/**
 * Workshop manual. A cover with an exploded drawing and a parts list, then
 * chapters with a thumb index at the edge. Printed in two colors: ink and yellow.
 */
import { connection, exploded } from "./lib/art.mjs";
import { LEAD, REPO, SENTENCE, SYMPTOMS } from "./lib/content.mjs";
import { dark, light, vars } from "./lib/palette.mjs";
import { baseCss, colors, pathCss } from "./lib/parts.mjs";

export const fonts = [["Besley", 500, "besley-latin-500-normal"], ["Besley", 700, "besley-latin-700-normal"], ["Libre Franklin", 400, "libre-franklin-latin-400-normal"], ["Libre Franklin", 600, "libre-franklin-latin-600-normal"], ["IBM Plex Mono", 400, "ibm-plex-mono-latin-400-normal"]];

const css = `${baseCss}${colors(vars(light), vars(dark))}${pathCss}
body{background:var(--paper);color:var(--text);font:400 17px/1.62 "Libre Franklin",Arial,sans-serif}
a{color:var(--link);text-underline-offset:.18em;text-decoration-thickness:1px}:focus-visible{outline:3px solid var(--spot);outline-offset:2px;box-shadow:0 0 0 2px var(--ink)}
.book{max-width:1220px;margin:0 auto;padding:0 96px 60px 48px}
h1,h2,h3{font-family:"Besley",Georgia,serif;color:var(--ink);line-height:1.2;font-weight:700}p{margin:0 0 14px;max-width:42em}
/* cover */
.cover{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);grid-template-rows:auto 1fr;gap:0 54px;padding-top:44px;align-items:start}
h1{font-size:clamp(1.75rem,3.1vw,2.55rem);margin:0 0 16px;text-wrap:balance}.lead{font-size:1.1rem;line-height:1.55;margin:0 0 30px;max-width:30em}
.cover figure{margin:0;grid-column:2;grid-row:1/3;align-self:center}.exploded{width:100%;max-height:min(690px,86vh)}
.find{border-top:3px solid var(--ink)}.find h2{font-size:1.15rem;margin:14px 0 6px}
.choice{--on:0;display:grid;grid-template-columns:1fr auto;gap:0 20px;padding:13px 12px;margin:0 -12px;border-bottom:1px solid var(--rule);text-decoration:none;color:var(--text);align-items:baseline;background:linear-gradient(var(--spot),var(--spot)) no-repeat 0 0/calc(var(--on)*8px) 100%}.choice:hover{background-color:var(--wash)}.choice b{font-weight:600}.choice span{grid-column:1;font-size:.94rem;color:var(--soft)}.choice i{font-style:normal;grid-row:1/3;grid-column:2;font:500 1rem "Besley",serif;color:var(--ink);text-decoration:underline;text-underline-offset:.2em}
.show-all{margin-top:12px}
.partslist{grid-column:1/-1;margin:26px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(4,1fr);gap:6px 34px;border-top:1px solid var(--rule);padding-top:20px;font-size:.93rem;line-height:1.5}.partslist li{padding:0 0 12px 34px;position:relative}.partslist b{font-weight:600}
.n{position:absolute;left:0;top:0;width:23px;height:23px;border:1.4px solid var(--ink);border-radius:50%;text-align:center;font:500 .8rem/20px "Besley",serif;color:var(--ink)}
/* drawing */
.i-top,.i-left,.i-right,.i-open,.i-ring,.i-fan,.i-hub,.i-label,.i-screen{stroke:var(--ink);stroke-width:.9;stroke-linejoin:round}.i-top,.i-ring,.i-hub,.i-label,.i-fan{fill:var(--a)}.i-left{fill:var(--b)}.i-right{fill:var(--c)}.i-pcb .i-top{fill:var(--spot)}.i-dark .i-top{fill:var(--d)}.i-dark :is(.i-left,.i-right){fill:var(--e)}.i-open{fill:var(--hole)}.i-screen{fill:var(--c)}.i-text{stroke:var(--ink);stroke-width:2;fill:none}.i-key{stroke:var(--a);stroke-width:.7}
.i-guide{stroke:var(--ink);stroke-width:.8;stroke-dasharray:5 4}.i-lead,.i-blade,.i-leader{fill:none;stroke:var(--ink);stroke-width:1.1}.i-lead{stroke-width:4;stroke-linecap:round}.i-leader-dot{fill:var(--ink)}.i-tag{fill:var(--paper);stroke:var(--ink);stroke-width:1.3}.i-callout text{font:500 14px "Besley",serif;fill:var(--ink)}.led{fill:var(--spot);stroke:var(--ink);stroke-width:.7}
/* thumb index */
.thumb{position:fixed;right:0;top:50%;transform:translateY(-50%);display:grid;gap:6px;z-index:5}.thumb b{display:block;font:700 1.15rem/1.1 "Besley",serif}.thumb a[aria-current]{background:var(--spot);color:var(--spot-ink)}.thumb a{display:block;width:70px;padding:9px 0 8px;text-align:center;font:400 .82rem/1.2 "Libre Franklin",Arial,sans-serif;background:var(--ink);color:var(--paper);text-decoration:none;border-radius:4px 0 0 4px}.thumb a:hover,.thumb a:focus-visible{background:var(--spot);color:var(--spot-ink)}
.corner{position:absolute;right:16px;top:10px;font-size:.88rem;display:flex;gap:20px}.corner a{padding:1px 0}.themes{background:none;border:0;padding:1px 0;text-decoration:underline;text-underline-offset:.2em;cursor:pointer;color:var(--link)}
/* chapters */
.chapter{margin-top:76px;border-top:12px solid var(--ink);padding-top:18px;scroll-margin-top:0;display:block}.chapter>h2{font-size:clamp(1.6rem,2.8vw,2.2rem);margin:0 0 20px;display:grid;grid-template-columns:74px 1fr}.chapter>h2 span{color:var(--ink)}
.in{margin-left:74px}.switch{font-size:.92rem;color:var(--soft)}h3{font-size:1.24rem;margin:38px 0 10px}h4{font:600 1rem/1.4 "Libre Franklin",Arial,sans-serif;margin:24px 0 6px;color:var(--ink)}
table{width:100%;font-size:.95rem;line-height:1.5}th,td{padding:11px 18px 11px 0;border-bottom:1px solid var(--rule)}thead th{border-bottom:2px solid var(--ink);color:var(--ink);font-weight:600}tbody th{font-weight:600}
.chart th:first-child{width:24%}.chart td:nth-child(2){width:27%}
.ex{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:0 44px;padding:6px 0 14px}.example{border-top:1px solid var(--ink);scroll-margin-top:10px}.example>summary{font:700 1.2rem/1.35 "Besley",serif;color:var(--ink);padding:14px 0}.example:first-of-type{margin-top:34px}.example:last-of-type{border-bottom:1px solid var(--ink)}.example h3{margin:0 0 10px;font-size:1.2rem}.example .answer{font-size:.98rem}
ol.steps,ol.first{list-style:none;margin:0;padding:0;counter-reset:s}.steps>li,.first>li{counter-increment:s;position:relative;padding:0 0 20px 44px}.steps>li::before,.first>li::before{content:counter(s);position:absolute;left:0;top:0;font:700 1.35rem/1.15 "Besley",serif;color:var(--ink)}.steps p{margin:0 0 5px}.steps .do{font-size:.92rem;color:var(--soft)}.steps .args{color:var(--soft)}
pre{font:400 .83rem/1.62 "IBM Plex Mono",Consolas,monospace}.key{background:var(--mark);padding:9px 13px;margin:0 0 6px;border-left:4px solid var(--spot)}.full summary{font-size:.88rem;color:var(--link)}.full pre{border:1px solid var(--rule);padding:12px 14px;margin:8px 0;max-height:400px;overflow:auto}
.fine{font-size:.9rem;color:var(--soft)}code{font:400 .89em "IBM Plex Mono",Consolas,monospace;overflow-wrap:anywhere}
.code{border:1.4px solid var(--ink);margin:0 0 12px;background:var(--wash);max-width:60em}.code pre{padding:13px 82px 13px 16px}.code code{font-size:1em}.copy{position:absolute;right:8px;top:8px;background:var(--ink);color:var(--paper);border:0;padding:4px 11px;font-size:.82rem;cursor:pointer}
.sideby{display:grid;grid-template-columns:1fr 1fr;gap:0 48px}.sideby h3:first-child{margin-top:14px}
.asks{list-style:none;padding:0;margin:0;font-size:.98rem}.asks li{display:grid;grid-template-columns:1.25fr 1fr;gap:20px;padding:8px 0;border-bottom:1px solid var(--rule)}
figure{margin:0 0 20px}figcaption{font-size:.92rem;color:var(--soft);max-width:36em;margin-top:8px}.withfig{display:grid;grid-template-columns:1fr 1fr;gap:44px;align-items:center}
dl{margin:0}dt{font-weight:600;color:var(--ink)}dd{margin:0}.kit{display:grid;grid-template-columns:15em 1fr}.kit>*{padding:10px 0;border-bottom:1px solid var(--rule)}.kit dt{padding-right:20px}.words{display:grid;grid-template-columns:10em 1fr}.words>*{padding:7px 0}.first h3{margin:0 0 6px;padding-top:2px;font-size:1.1rem}
.notice{border:2px solid var(--ink);display:grid;grid-template-columns:104px 1fr;margin:0 0 16px}.notice>div:first-child{background:var(--spot);display:grid;place-items:center;border-right:2px solid var(--ink)}.notice svg{width:62px}.notice>div:last-child{padding:16px 22px 4px}.notice h3{margin:0 0 6px;font-size:1.08rem}.notice.plain>div:first-child{background:var(--wash)}
.trouble dt{padding-right:18px}.plainlist{list-style:none;padding:0;font-size:.95rem}.plainlist li{padding:4px 0}.fold{border-top:1px solid var(--rule)}.fold>summary{padding:13px 0;font-weight:600;color:var(--ink)}.settings td:last-child{min-width:21em}.settings th,.settings td{font-size:.88rem;font-weight:400}.settings tbody th{white-space:nowrap}.settings thead th{font-weight:600}
.finder{background:var(--wash);padding:16px 20px;margin-bottom:22px}.finder label[for]{display:block;font-weight:600;margin-bottom:5px}.finder input[type=search]{width:100%;padding:9px 12px;border:1.5px solid var(--ink);background:var(--paper)}.finder fieldset{border:0;margin:12px 0 6px;padding:0;font-size:.92rem;display:flex;flex-wrap:wrap;gap:4px 20px}.finder legend{float:left;margin-right:16px;font-weight:600}.count{margin:0;font-size:.9rem;color:var(--soft)}
.cat{display:grid;grid-template-columns:172px 1fr;gap:0 24px;border-top:2px solid var(--ink);margin-top:20px}.cat h3{grid-row:1/99;font-size:1.02rem;margin:12px 0}.tool{grid-column:2;border-bottom:1px solid var(--rule);scroll-margin-top:10px}.tool>summary{display:grid;grid-template-columns:1fr auto;padding:10px 0;list-style:none;line-height:1.5;font-size:.95rem}.tool>summary::-webkit-details-marker{display:none}.tool>summary:hover .tool-n{text-decoration:underline}.tool-n{font-weight:600;color:var(--link);display:inline-block;min-width:11.5em}.tool-k{font-size:.85rem;align-self:center}.k-confirm,.k-changes{background:var(--spot);color:var(--spot-ink);padding:0 7px}.tool-d{grid-column:1/-1;grid-row:2;color:var(--text)}.tool-b{font-size:.92rem;padding:0 0 14px 20px;border-left:4px solid var(--spot);margin-bottom:12px}.tool-b dl{display:grid;grid-template-columns:max-content 1fr;gap:5px 20px}.tool-b dt em{font-style:normal;font-weight:400;color:var(--soft)}
footer{border-top:1px solid var(--ink);margin-top:70px;padding-top:18px;font-size:.9rem;color:var(--soft)}footer p{max-width:none;margin-bottom:6px}
@media(max-width:1180px){.partslist{grid-template-columns:1fr 1fr}}@media(max-width:940px){.book{padding:0 18px 90px}.cover,.sideby,.ex,.withfig{grid-template-columns:minmax(0,1fr);gap:0}.cover{padding-top:46px}.cover figure{grid-column:1;grid-row:auto;margin-top:22px}.exploded{max-height:480px}.partslist{grid-template-columns:1fr}.in{margin-left:0}.chapter>h2{grid-template-columns:44px 1fr}.chapter{margin-top:52px}.thumb{top:auto;bottom:0;left:0;right:0;transform:none;grid-auto-flow:column;gap:1px;background:var(--paper)}.thumb a{width:auto;padding:7px 0 6px;font-size:.76rem;border-radius:0}.chart thead{display:none}.chart tr{display:block;border-bottom:1px solid var(--rule);padding:10px 0}.chart :is(td,th){display:block;width:auto!important;border:0;padding:2px 0}.asks li,.kit,.words,.cat{grid-template-columns:1fr;gap:0}.kit dt{border:0;padding-bottom:0}.kit dd,.words dd{padding-top:2px}.cat h3{grid-row:auto}.tool{grid-column:1}.tool-b dl{grid-template-columns:1fr}.notice{grid-template-columns:60px 1fr}.notice svg{width:42px}.code pre{padding:13px 14px 46px}.copy{top:auto;bottom:8px}}`;

const icon = {
  warn: `<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 6L56 52H4Z" fill="#fff" stroke="#20264a" stroke-width="2.6" stroke-linejoin="round"/><path d="M30 22v15M30 42v5" stroke="#20264a" stroke-width="5"/></svg>`,
  look: `<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M4 30C16 12 44 12 56 30C44 48 16 48 4 30Z" fill="var(--a)" stroke="var(--ink)" stroke-width="2.4"/><circle cx="30" cy="30" r="9.5" fill="var(--ink)"/></svg>`,
  ask: `<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M22 54V30l-6-6c-4-4 1-9 5-6l6 5V9c0-5 7-5 7 0v12l12 3c4 1 5 4 4 8l-3 22z" fill="#fff" stroke="#20264a" stroke-width="2.4" stroke-linejoin="round"/><path d="M26 47h18" stroke="#20264a" stroke-width="2.4"/></svg>`,
  key: `<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M27 30H56v9h-6v-5h-5v7h-6v-7H27z" fill="var(--a)" stroke="var(--ink)" stroke-width="2.4" stroke-linejoin="round"/><circle cx="17" cy="32" r="12" fill="var(--a)" stroke="var(--ink)" stroke-width="2.4"/><circle cx="14" cy="32" r="3.6" fill="var(--ink)"/></svg>`,
};

export function render(p) {
  const { d, setup, safety } = p;
  const chapterOf = { owner: 1, developer: 2, new: 3 };
  const parts = [
    ["Lid", "Keep the vents clear. A covered lid is a common cause of heat."],
    ["Cooler and fan", `If the fan never stops, ask what is using the processor. ${p.toolList(["piStatus", "containerInspect"])}`],
    ["Processor", `Temperature, clock speed and heat warnings. ${p.toolList(["piStatus"])}`],
    ["Memory", `What each container uses, and its limit. ${p.toolList(["containerInspect"])}`],
    ["Network port", `Addresses, open ports and blocked sites. ${p.toolList(["networkInfo", "openPorts", "adguardQueryLog"])}`],
    ["Power port", `A weak supply shows as under-voltage. ${p.toolList(["piStatus"])}`],
    ["Case", "Leave some space around it. A shelf with moving air will do."],
    ["Backup drive", `Snapshots, their age, and getting files back. ${p.toolList(["backupStatus", "backupRestore"])}`],
  ];
  const notice = (ic, title, body, plain) => `<div class="notice${plain ? " plain" : ""}"><div>${icon[ic]}</div><div><h3>${title}</h3>${body}</div></div>`;
  const chapter = (num, id, title, body, cls = "") => `${cls ? `<i id="chapter-${num}"></i>` : ""}<section class="chapter ${cls}" id="${id}" data-chapter="${num}"><h2><span>${num}</span>${title}</h2><div class="in">${body}</div></section>`;
  return { css, body: `
<a class="skip" href="#tools">Skip to the tools</a><div class="corner"><a href="${REPO}">Source on GitHub</a><button type="button" class="themes">Dark colors</button></div>
<nav class="thumb" aria-label="Chapters">${[["chapter-1", "Faults"], ["chapter-2", "Install"], ["chapter-3", "Start"], ["safety", "Safety"], ["tools", "Tools"]].map(([id, t], i) => `<a href="#${id}"><b>${i + 1}</b>${t}</a>`).join("")}</nav>
<div class="book"><header class="cover" id="everyone"><div><h1>${SENTENCE}</h1><p class="lead">${LEAD}</p></div>
<nav class="find" aria-label="Choose your path"><h2>Which one are you?</h2>${p.paths.map((x) => `<a class="choice" href="#${x.id}"><b>${x.who}</b><span>${x.gets}</span><i>Chapter ${chapterOf[x.id]}</i></a>`).join("")}<a class="show-all" href="#everyone">Show every chapter</a></nav>
<figure>${exploded({ title: "A small home server taken apart: lid, cooler, board, case and backup drive", callouts: [[1, "lid", 160, -345], [2, "cooler", 232, -190], [3, "cpu", -146, -95], [4, "memory", 236, -112], [5, "network", 232, 26], [6, "power", -146, 40], [7, "tray", -120, 150], [8, "drive", 284, 66]] })}</figure>
<ol class="partslist">${parts.map(([a, b], i) => `<li><span class="n">${i + 1}</span><b>${a}.</b> ${b}</li>`).join("")}</ol></header>
<main id="main">
${chapter(1, "owner", "Finding a fault", `
${p.switcher("owner")}<p>Describe what you see in your own words. The assistant picks the tools, reads what comes back and tells you what it found. These five were recorded on a simulated Pi.</p>
<table class="chart"><thead><tr><th scope="col">What you notice</th><th scope="col">What to ask</th><th scope="col">What it turned out to be</th></tr></thead><tbody>${p.jobs.map((j) => `<tr><th scope="row"><a href="#job-${j.id}">${SYMPTOMS[j.id]}</a></th><td>${p.esc(j.question)}</td><td>${p.esc(CAUSES[j.id])}</td></tr>`).join("")}</tbody></table>
<p class="fine" style="margin-top:16px">${p.disclosure}</p>
${p.jobs.map((j, i) => `<details class="example" id="job-${j.id}"${i ? "" : " open"}><summary>${p.esc(j.question)}</summary><div class="ex"><div><p class="answer">${p.esc(j.summary)}</p></div><ol class="steps">${j.steps.map((s) => `<li><p>${s.why}</p><p class="do">${p.call(s)}</p>${p.keyLines(s)}${p.full(s)}</li>`).join("")}</ol></div></details>`).join("")}
<h3>More questions, and the tools that answer them</h3><ul class="asks">${p.asks.map((a) => `<li><span>${a.q}</span><span>${a.tools}</span></li>`).join("")}</ul>
<div class="solo-owner"><h3>Add it to your assistant</h3>${setup.need}<h4>If you have not used ssh to that server before</h4>${setup.hostkey}<h4>Claude Code</h4>${setup.claude}${setup.values}<h4>Cursor</h4>${setup.cursor}${setup.first}${setup.check}</div>`, "path")}
${chapter(2, "developer", "Installing the server", `${p.switcher("developer")}<i id="install"></i><div class="withfig" id="setup"><div><p>The MCP server runs on your computer. Your assistant starts it, asks it for tools over stdio, and it runs commands on your home server over SSH. Nothing is installed on the home server.</p>${setup.need}${setup.values}</div><figure>${connection({ title: "A laptop and a small server, each on a cable to the router between them" })}<figcaption>Your computer, on the left, holds the assistant, the MCP server and your SSH key. The home server, on the right, is reached over SSH and runs the services you already have.</figcaption></figure></div>
<h3 id="first-connection">The first connection</h3>${setup.hostkey}<div class="sideby"><div><h3>Claude Code</h3>${setup.claude}<h3>Other clients</h3>${setup.other}</div><div><h3 id="setup-cursor">Cursor</h3>${setup.cursor}</div></div><h3>First start</h3>${setup.first}${setup.check}${setup.tested}<h3 id="trouble">If it does not connect</h3>${setup.trouble}
<details class="fold" id="skills"><summary>Skills, and how to load them</summary>${setup.skills}<h4>All ${d.skills.length} skills</h4>${p.skills}</details><details class="fold" id="rules"><summary>Rules</summary><p>These come with the Cursor plugin above.</p>${p.rules}</details><details class="fold"><summary>Several servers, and sudo</summary>${setup.many}${setup.sudo}</details><details class="fold"><summary>Build from source</summary>${setup.source}</details><details class="fold" id="settings"><summary>All ${d.settings.length} settings</summary>${p.settings}</details>`, "path")}
${chapter(3, "new", "Starting from nothing", `${p.switcher("new")}<p>A home lab is a computer at home that stays on and runs things for you. This project does not build one for you. It lets an AI assistant take care of the one you have, so you can ask what is wrong in plain words and see how it was found.</p>
<h3>What to have first</h3><dl class="kit">${p.shopping.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
<h3>From a bare board to your first question</h3><ol class="first">${p.first.map(([a, b]) => `<li><h3>${a}</h3>${b}</li>`).join("")}</ol>
<h3>The words</h3><dl class="words">${p.words.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`, "path")}
${chapter(4, "safety", "Before you connect it", `${safety.connect}<h3>What each kind of tool does</h3>${notice("look", "Tools that look things up", safety.looks, true)}${notice("ask", "Tools that change things, and need confirm", safety.always)}${notice("warn", "Tools that change things without that step", safety.never)}${notice("key", "Your SSH key", safety.keys, true)}<h3>Practicing without a server</h3>${safety.dry}`)}
${chapter(5, "tools", `All ${d.tools.length} tools`, `<i id="mcp-tools"></i><i id="toolSearch"></i>${p.reference()}`)}
</main><footer id="changelog"><i id="related"></i>${p.footer}</footer></div>
<script>(()=>{const t=[...document.querySelectorAll(".thumb a")],o=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)t.forEach((a,i)=>i+1===+e.target.dataset.chapter?a.setAttribute("aria-current","true"):a.removeAttribute("aria-current"))}),{rootMargin:"-30% 0px -65% 0px"});document.querySelectorAll("[data-chapter]").forEach(x=>o.observe(x))})()</script>` };
}
const CAUSES = {
  unhealthy: "The container lost its database and stopped trying to reconnect. A restart fixed it.",
  heat: "One container was using nearly four processor cores, and the board slowed itself to cool down.",
  backup: "It had failed four nights in a row, because a container had been renamed.",
  disk: "35 old container images nobody was using.",
  blocked: "The ad blocker had a rule against the address the pictures come from.",
};
