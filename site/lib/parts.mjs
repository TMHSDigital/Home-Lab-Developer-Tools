/** Page parts: recordings, setup, tools, safety. */
import { ALSO, ASKS, PACKAGE, PATHS, REPO, SHOPPING, STEPS, WORDS } from "./content.mjs";

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** `code` spans and [links](url) from the README's Markdown, after escaping. */
export const md = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/ -- /g, ", ");
/** Tool descriptions are written for assistants; drop what the page says another way. */
const tidy = (s) => s.replace(/\s*\(requires confirm=true[^)]*\)/gi, "").replace(/\s*Read-only\.?/g, "").trim();

export function makeParts(d) {
  const byShort = new Map(d.tools.map((t) => [t.short, t]));
  const tool = (short) => {
    if (!byShort.has(short)) throw new Error(`No tool called ${short}`);
    return `<a class="toolname" href="#tool-${short}">${short}</a>`;
  };
  const toolList = (names) => names.map(tool).join(", ");

  const jobs = d.recordings.jobs.map((job) => {
    const notes = STEPS[job.id];
    if (notes?.length !== job.steps.length) throw new Error(`Notes for ${job.id} do not match its recording`);
    return {
      ...job,
      steps: job.steps.map((s, i) => {
        for (const k of notes[i].key) if (!s.result.includes(k)) throw new Error(`${job.id} step ${i + 1}: "${k}" is not in the recording`);
        return { ...s, ...notes[i], short: s.tool.replace("homelab_", "") };
      }),
    };
  });
  const args = (a) => {
    const list = Object.entries(a);
    return list.length ? list.map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ") : "";
  };
  const keyLines = (s) => `<pre class="key" tabindex="0">${s.key.map(esc).join("\n")}</pre>`;
  const full = (s) => `<details class="full"><summary>Full result</summary><pre tabindex="0">${esc(s.result)}</pre></details>`;
  const call = (s) => `${tool(s.short)}${args(s.args) ? ` <span class="args">${esc(args(s.args))}</span>` : ""}`;
  const disclosure =
    `Recorded from version ${d.recordings.version} against a simulated Pi with made-up names and data. ` +
    "We chose the questions and the tools; no AI model took part. The tool results are unedited, and the answers were written by hand.";

  const claudeAdd = `claude mcp add --scope user homelab -e HOMELAB_PI_HOST=raspberrypi.local -e HOMELAB_PI_USER=pi -e HOMELAB_PI_KEY_PATH=~/.ssh/id_ed25519 -- npx -y ${PACKAGE}`;
  const json = JSON.stringify({ mcpServers: { homelab: { type: "stdio", command: "npx", args: ["-y", PACKAGE], env: { HOMELAB_PI_HOST: "raspberrypi.local", HOMELAB_PI_USER: "pi", HOMELAB_PI_KEY_PATH: "~/.ssh/id_ed25519" } } } }, null, 2)
    .replace(/\[\s+"-y",\s+("[^"]+")\s+\]/, '["-y", $1]');
  const code = (text, label) => `<div class="code"><pre tabindex="0"><code>${esc(text)}</code></pre><button type="button" class="copy" data-copy="${esc(text)}" aria-label="Copy ${esc(label)}">Copy</button></div>`;

  const setup = {
    values: `<p>Change three values to match your server: its address (<code>HOMELAB_PI_HOST</code>), the user you sign in as (<code>HOMELAB_PI_USER</code>), and where your SSH private key is (<code>HOMELAB_PI_KEY_PATH</code>). A key with a passphrase only works through an SSH agent that sets <code>SSH_AUTH_SOCK</code>, with the last value left out. On Windows, a separate key without a passphrase is simpler.</p>`,
    claude: `${code(claudeAdd, "the Claude Code command")}<p>Run it once in a terminal. <code>--scope user</code> makes the tools available in every folder.</p>`,
    cursor: `${code(json, "the Cursor settings")}<p>Save this as <code>.cursor/mcp.json</code> in your home folder for every project, or inside one project.</p>`,
    tested: `<p class="fine">Tested on Windows with version 0.33.0: npx, the npm install, the build from source, and Claude Code. The Cursor and VS Code steps follow those editors' own documentation and have not been tried inside them. Nothing here has been tested on a Mac or Linux yet.</p>`,
    other: `<p>Any client that starts MCP servers over stdio can run <code>npx -y ${PACKAGE}</code> with the same three settings. VS Code reads the Cursor block from <code>.mcp.json</code> in the workspace.</p>`,
    first: `<p>The first start downloads the package, which took about a minute on an empty cache in our test. If your assistant gives up waiting, start it again. To download it beforehand, run <code>npm install -g ${PACKAGE}</code> and use <code>homelab-mcp</code> as the command.</p>`,
    need: `<p>You need Node.js ${d.node} or newer, and an SSH key that already signs in to your server. <a href="#new">No key yet? Start here</a>. Read <a href="#safety">Before you connect it</a> first.</p>`,
    hostkey: `<p>The MCP server signs in only to a machine whose SSH host key this computer already knows. If you have used <code>ssh</code> from this computer to the same name before, there is nothing to do. If not, do this once:</p><ol><li>On the server itself, with its own screen and keyboard, run the first command. It prints the machine's fingerprint, which starts with <code>SHA256:</code>.</li><li>On this computer, run the second command. It shows a fingerprint too. Type <code>yes</code> only if the two are the same.</li></ol>${code("ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub", "the command for the server")}${code("ssh pi@raspberrypi.local", "the command for this computer")}<p>Use the same name here and in <code>HOMELAB_PI_HOST</code>: knowing <code>raspberrypi.local</code> does not cover the server's number address. Instead of the second command you can put the fingerprint in <code>HOMELAB_PI_HOST_KEY</code>.</p>`,
    trouble: `<dl class="words trouble"><dt>The host key is not known on this computer</dt><dd>This computer has not met the server under that name. Do the <a href="#first-connection">first connection</a>, with the same name as in <code>HOMELAB_PI_HOST</code>. If the assistant runs under another account or in a container, it does not see your list of known machines: set <code>HOMELAB_PI_HOST_KEY</code> or <code>HOMELAB_KNOWN_HOSTS</code>.</dd><dt>The host key has changed, or does not match</dt><dd>This is expected after you reinstall the server's system. Otherwise stop: another machine may be answering in its place. If you expected it, read the fingerprint on the server's own screen again. Then run <code>ssh-keygen -R raspberrypi.local</code> and <code>ssh pi@raspberrypi.local</code>, and compare. If you set <code>HOMELAB_PI_HOST_KEY</code>, update that instead.</dd><dt>A name or path is refused</dt><dd>Names and paths are checked before anything is sent. Container names have only letters, digits, <code>_</code>, <code>.</code> and <code>-</code>. ${tool("diskUsage")} takes one path, and ${tool("backupRestore")} one target; both start with <code>/</code> or <code>~/</code>. Compose files must be in <code>HOMELAB_COMPOSE_DIR</code> or listed in <code>HOMELAB_COMPOSE_FILES</code>.</dd><dt>The sign-in fails</dt><dd>Run <code>ssh pi@raspberrypi.local</code> in a terminal. If that asks for a password, the server does not have your public key yet.</dd></dl>`,
    check: `<p>Then ask: <q>Can you reach my Pi?</q> The assistant should call ${tool("sshTest")} and answer with the server's name and how long it has been running.</p>`,
    source: `${code(`git clone ${REPO}.git\ncd Home-Lab-Developer-Tools/mcp-server\nnpm install\nnpm run build`, "the build commands")}<p>Use <code>node</code> as the command, and the full path to <code>mcp-server/dist/index.js</code> as its argument.</p>`,
    skills:
      `<p>The npm package holds the tools. The ${d.skills.length} skills and ${d.rules.length} rules come from the repository. Skills teach the assistant how to do a job well; rules flag common mistakes while you edit files.</p>` +
      `<p>Claude Code loads the skills, but not the rules, for one session:</p>${code(`git clone ${REPO}.git\nclaude --plugin-dir ./Home-Lab-Developer-Tools`, "the Claude Code skills commands")}` +
      `<p>Cursor loads both. Clone into its local plugins folder, then run <q>Developer: Reload Window</q>. Cursor skips a link to a folder kept elsewhere, so clone it there. It also starts a local copy of the tools, which needs the build from source.</p>${code(`git clone ${REPO}.git "$HOME/.cursor/plugins/local/home-lab-developer-tools"`, "the Cursor plugin command")}`,
    many: `<p>For more than one server, set <code>HOMELAB_NODES</code>. Tools then take a <code>node</code> name, and several of the ones that look things up accept <code>all</code>. Each server needs its own <a href="#first-connection">first connection</a>, or its fingerprint as <code>hostKey</code> in its entry.</p>${code(`{"nas":{"host":"nas.home.example","user":"admin","keyPath":"~/.ssh/id_ed25519"}}`, "the HOMELAB_NODES example")}`,
    sudo: `<p>Some tools, such as the backup and firewall ones, use <code>sudo</code> on the server. They cannot type a password, so that account needs passwordless <code>sudo</code> for those commands.</p><p>Each tool also needs the program it manages on the server, such as Docker or restic.</p>`,
  };

  const settings = `<div class="tablewrap" tabindex="0" role="region" aria-label="Settings"><table class="settings"><thead><tr><th scope="col">Setting</th><th scope="col">Default</th><th scope="col">What it does</th></tr></thead><tbody>${d.settings
    .map((s) => `<tr><th scope="row"><code>${s.name}</code></th><td>${s.default.startsWith("(") ? esc(s.default.slice(1, -1)) : `<code>${esc(s.default)}</code>`}</td><td>${md(s.description)}</td></tr>`).join("")}</tbody></table></div>`;

  const kind = (t) => (t.readOnly ? "Looks" : t.asks === "always" ? "Changes, needs confirm" : t.asks === "sometimes" ? "Changes, confirm to upgrade" : "Changes, no confirm");
  const kindKey = (t) => (t.readOnly ? "looks" : t.asks ? "confirm" : "changes");
  const toolRow = (t) =>
    `<details class="tool" id="tool-${t.short}" data-kind="${kindKey(t)}" data-text="${esc(`${t.name} ${t.description} ${t.category} ${ALSO[t.short] ?? ""}`.toLowerCase())}">` +
    `<summary><span class="tool-n">${t.short}</span><span class="tool-d">${md(tidy(t.description))}</span><span class="tool-k k-${kindKey(t)}">${kind(t)}</span></summary>` +
    `<div class="tool-b"><p>Full name <code>${t.name}</code></p>` +
    (t.params.length
      ? `<dl>${t.params.map((p) => `<dt><code>${p.name}</code>${p.required ? " <em>required</em>" : ""}</dt><dd>${md(p.description)}${p.options ? ` One of: ${p.options.map((o) => `<code>${esc(o)}</code>`).join(", ")}.` : ""}${p.default !== undefined ? ` Default <code>${esc(typeof p.default === "string" ? p.default : JSON.stringify(p.default))}</code>.` : ""}</dd>`).join("")}</dl>`
      : "<p>Takes no settings.</p>") + `</div></details>`;
  const reference = (heading = "h3") =>
    `<form class="finder" role="search" onsubmit="return false" hidden><label for="q">Search the ${d.tools.length} tools</label><input id="q" type="search" autocomplete="off" spellcheck="false">` +
    `<fieldset><legend>Show</legend>${[["all", "All"], ["looks", "Looks things up"], ["confirm", "Changes, needs confirm"], ["changes", "Changes, no confirm"]].map(([v, l], i) => `<label><input type="radio" name="kind" value="${v}"${i ? "" : " checked"}> ${l}</label>`).join("")}</fieldset>` +
    `<p class="count" role="status" aria-live="polite"></p></form>` +
    d.categories.map((c) => `<section class="cat" id="tools-${c.name.toLowerCase().replace(/[^a-z]+/g, "-")}"><${heading}>${esc(c.name)}</${heading}>${c.tools.map(toolRow).join("")}</section>`).join("") +
    `<p class="nothing" hidden>No tool matches. Try a plainer word, such as <q>disk</q> or <q>backup</q>.</p>`;

  const looks = d.tools.filter((t) => t.readOnly);
  const always = d.tools.filter((t) => t.asks === "always");
  const never = d.tools.filter((t) => !t.readOnly && !t.asks);
  const some = d.tools.filter((t) => t.asks === "sometimes");
  if (some.length !== 1 || some[0].short !== "aptUpdate") throw new Error("The safety text describes aptUpdate as the one tool that asks only sometimes; check it.");
  const safety = {
    /** Approved by the project owner; change it only with their agreement. */
    connect: `<p>This server lets an AI assistant run commands on your machine over SSH. It can read logs and settings, restart services, install updates, change DNS records, restore backups and reboot. It can do whatever the SSH user you give it can do, and on a Raspberry Pi that user often has full <code>sudo</code> rights. Use an account with only the rights you need, and keep backups.</p><ul><li><strong>Keep permission prompts on.</strong> Assistants read text that other people can write: log lines, container names, web pages. Such text can try to talk the assistant into a harmful action. Read each request before you approve it, above all <code>homelab_nodeExec</code>, which runs any command. Tools that restart, change or delete things need <code>confirm=true</code>, but the assistant sets that itself, so it does not replace your own approval.</li><li><strong>Check the host key once.</strong> The server refuses a machine whose SSH key it does not know, or whose key has changed. If you have not used <code>ssh</code> from this computer to the node before, compare the fingerprint as described in <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/blob/main/SECURITY.md#first-connection">First connection</a>. Do not let the assistant accept a key for you.</li><li><strong>Passwords are hidden, but not every secret.</strong> The server removes the passwords and tokens in its own settings from what it returns. It can miss one that is very short, split over lines, cut off or encoded in an unusual way, and it does not know other secrets in your logs or files. Whatever a tool returns goes to your AI provider.</li></ul><p>The built-in block on commands such as <code>rm -rf /</code> is a last safety net against accidents. It does not stop someone who means harm.</p>`,
    counts: { looks: looks.length, always: always.length, never: never.length, changes: d.tools.length - looks.length },
    looks: `<p>${looks.length} of the ${d.tools.length} tools are for looking: status, logs, lists and searches.</p>`,
    always: `<p>${always.length} tools change something and need <code>confirm: true</code>. With <code>confirm: false</code> they show which home server and which command, and run nothing. They are ${toolList(always.map((t) => t.short))}.</p><p>${tool("aptUpdate")} refreshes the package list right away, and needs the same confirmation before it upgrades anything.</p>`,
    never: `<p>${never.length === 2 ? "Two tools act" : `${never.length} tools act`} without that step: ${toolList(never.map((t) => t.short))}. One downloads newer images without starting them; the other sends a notification.</p>`,
    keys: `<p>The MCP server runs on your computer and reads your private key from the path you give it. The key is used to sign in and is not copied to your home server or passed to the assistant. If you leave the path empty, it uses your SSH agent.</p><p>The project itself collects nothing.</p>`,
    dry: `<p>Set <code>HOMELAB_DRY_RUN=true</code> to try things out: tools then describe the first command they would run and do not connect.</p>`,
  };

  const paths = PATHS;
  const first = [
    ["Put Linux on the small computer", `<p>For a Raspberry Pi, install <a href="https://www.raspberrypi.com/software/">Raspberry Pi Imager</a> on your main computer and put the memory card in it. Choose your board, Raspberry Pi OS and the card. When it offers to customize the settings, set the computer's name to <code>raspberrypi</code>, choose a user name and password, and turn on SSH. These steps use <code>pi</code> as the user name.</p><p>On a spare PC, install Debian or Ubuntu Server instead and choose the SSH server option while installing. Use its own name or address wherever these steps say <code>raspberrypi.local</code>.</p>`],
    ["Turn it on", `<p>Put the card in the board, plug in the network cable, then the power. Give it a few minutes the first time.</p>`],
    ["Make an SSH key", `<p>Open a terminal on your main computer: Terminal on a Mac or Linux, PowerShell on Windows. Type this and press Enter.</p>${code("ssh-keygen -t ed25519", "the key command")}<p>Press Enter again to accept the suggested place. If it says a key is already there, answer <code>n</code> and use the one you have. When it asks for a passphrase, press Enter twice to set none for a first try.</p>`],
    ["Read the server's fingerprint", `<p>A fingerprint is a short code that proves you have reached the right machine. Connect a screen and a USB keyboard to the server for this one step; a TV will do. Sign in there, open a terminal if you see a desktop, and type:</p>${code("ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub", "the fingerprint command")}<p>Write down or photograph the part that starts with <code>SHA256:</code>.</p>`],
    ["Give the server the public half", `<p>On a Mac or Linux:</p>${code("ssh-copy-id pi@raspberrypi.local", "the Mac and Linux command")}<p>On Windows, in PowerShell:</p>${code('type $env:USERPROFILE\\.ssh\\id_ed25519.pub | ssh pi@raspberrypi.local "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"', "the Windows command")}<p>The first time, it shows the server's fingerprint and asks whether to go on. Type <code>yes</code> only if it is the one you wrote down. Then type the password you chose in step 1.</p>`],
    ["Check that you can sign in", `${code("ssh pi@raspberrypi.local", "the sign-in command")}<p>If it opens without asking for the password, the key works. Type <code>exit</code> to come back.</p>`],
    ["Connect your assistant", `<p>Read <a href="#safety">Before you connect it</a> first. On your main computer, install <a href="https://nodejs.org/">Node.js</a> ${d.node} or newer. If you use <a href="https://code.claude.com/docs/en/overview">Claude Code</a>, run this:</p>${code(claudeAdd, "the Claude Code command")}<details class="alt"><summary>If you use Cursor instead</summary>${setup.cursor}</details><p>The first start can take a minute; if your assistant gives up waiting, start it again. If that does not help, see <a href="#trouble">If it does not connect</a>.</p>`],
    ["Ask your first question", `<p>Try <q>How is my Pi doing?</q> The assistant should call ${tool("piStatus")} and tell you the temperature, memory, disk space and how long it has been on. It only looks, so it is a safe way to begin.</p>`],
  ];
  const switcher = (id) => {
    const [a, b] = PATHS.filter((x) => x.id !== id);
    return `<p class="switch">You are on the ${PATHS.find((x) => x.id === id).short.toLowerCase()} path. Change to <a href="#${a.id}">${a.short.toLowerCase()}</a> or <a href="#${b.id}">${b.short.toLowerCase()}</a>, or <a href="#everyone">show everything</a>.</p>`;
  };
  return {
    switcher, d, esc, md, code, tool, toolList, jobs, call, keyLines, full, disclosure, setup, settings, reference, safety, paths, first,
    asks: ASKS.map(([q, tools]) => ({ q, tools: toolList(tools) })),
    shopping: SHOPPING.map(([a, b]) => [a, b.replace("@NODE@", d.node)]),
    words: WORDS,
    skills: `<ul class="plainlist">${d.skills.map((s) => `<li><a href="${REPO}/blob/main/skills/${s.name}/SKILL.md">${s.name}</a> ${md(s.description)}</li>`).join("")}</ul>`,
    rules: `<ul class="plainlist">${d.rules.map((s) => `<li><a href="${REPO}/blob/main/rules/${s.name}.mdc">${s.name}</a> ${md(s.description)}</li>`).join("")}</ul>`,
    footer: `<p>Version ${d.version}. Made by <a href="https://github.com/TMHSDigital">TMHSDigital</a>. License <a href="${REPO}/blob/main/LICENSE">CC BY-NC-ND 4.0</a>, copyright 2026 TM Hospitality Strategies.</p><p><a href="${REPO}">Source code</a>, <a href="https://www.npmjs.com/package/${PACKAGE}">npm package</a>, <a href="${REPO}/blob/main/CHANGELOG.md">changes</a>, <a href="${REPO}/blob/main/SECURITY.md">report a security problem privately</a>.</p><p>Raspberry Pi is a trademark of Raspberry Pi Ltd, which has no connection with this project and does not endorse it. This page sets no cookies and tracks nothing.</p>`,
  };
}

/** Light and dark: the visitor's system decides until they press the button. */
export const colors = (light, dark) => `:root{color-scheme:light;${light}}@media(prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;${dark}}}:root[data-theme=dark]{color-scheme:dark;${dark}}`;

/**
 * Choosing a path works with CSS alone: a link to #owner, #developer or #new
 * (or to anything inside one) shows that path and hides the other two. With
 * no choice, all three are on the page.
 */
const chosen = PATHS.map((p) => {
  const on = `:is(html[data-path=${p.id}],html:not([data-path]):has(#${p.id}:target,#${p.id} :target))`;
  return `${on} .path:not(#${p.id}),${on} .only:not(.only-${p.id}){display:none}${on} .choice[href="#${p.id}"]{--on:1}${on} .show-all{display:inline-block}${on} .switch{display:block}${on} .solo-${p.id}{display:block}`;
}).join("");
/** Goes before pathCss: what to do when nobody has chosen. */
const unchosen = ".show-all,.solo-owner,.switch{display:none}";
export const pathCss = unchosen + chosen;

export const baseCss = `*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}body{margin:0}svg{display:block;max-width:100%;height:auto}pre{margin:0;overflow-x:auto;tab-size:14}button,input{font:inherit;color:inherit}[hidden]{display:none!important}.skip{position:absolute;left:-999px;top:0;z-index:9}.skip:focus{left:0}details>summary{cursor:pointer}.tablewrap{overflow-x:auto}table{border-collapse:collapse;text-align:left}th,td{vertical-align:top}.tool.hide,.cat.hide{display:none}.key{white-space:pre-wrap;overflow-wrap:anywhere}.alt{margin-bottom:14px}.alt>summary{margin-bottom:8px}.code{position:relative}.code pre{white-space:pre-wrap;overflow-wrap:anywhere}html:not(.js) .copy,html:not(.js) .themes{display:none}`;

/** Search, copy, theme and keeping the chosen path while you move around. */
export const script = `(()=>{const h=document.documentElement,f=document.querySelector(".finder");h.classList.add("js");const ids=${JSON.stringify(PATHS.map((p) => p.id))};
const route=()=>{const id=decodeURIComponent(location.hash.slice(1));const el=id&&document.getElementById(id);if(ids.includes(id))h.dataset.path=id;else if(id==="everyone"||id.startsWith("chapter-"))delete h.dataset.path;else if(el){const p=el.closest(".path");if(p&&h.dataset.path&&p.id!==h.dataset.path)h.dataset.path=p.id}
document.querySelectorAll(".choice").forEach(a=>a.getAttribute("href")==="#"+h.dataset.path?a.setAttribute("aria-current","true"):a.removeAttribute("aria-current"));
if(el){for(let e=el;e;e=e.parentElement)if(e.tagName==="DETAILS")e.open=true;if(el.classList.contains("hide")){const q=document.getElementById("q");q.value="";f.querySelector("[value=all]").checked=true;find()}el.scrollIntoView()}};
const t=document.querySelector(".themes");if(t){const dark=()=>h.dataset.theme?h.dataset.theme==="dark":matchMedia("(prefers-color-scheme:dark)").matches;const lab=()=>t.textContent=dark()?"Light colors":"Dark colors";t.onclick=()=>{h.dataset.theme=dark()?"light":"dark";try{localStorage.setItem("theme",h.dataset.theme)}catch{}lab()};lab()}
document.addEventListener("click",async e=>{const b=e.target.closest(".copy");if(!b)return;try{await navigator.clipboard.writeText(b.dataset.copy);b.textContent="Copied"}catch{b.textContent="Select it and copy"}setTimeout(()=>b.textContent="Copy",1800)});
const q=document.getElementById("q"),tools=[...document.querySelectorAll(".tool")];function find(){const w=q.value.toLowerCase().split(/\\s+/).filter(Boolean),k=f.querySelector("[name=kind]:checked").value;let n=0;for(const x of tools){const ok=(k==="all"||x.dataset.kind===k)&&w.every(s=>x.dataset.text.includes(s));x.classList.toggle("hide",!ok);n+=ok}
document.querySelectorAll(".cat").forEach(c=>c.classList.toggle("hide",!c.querySelector(".tool:not(.hide)")));f.querySelector(".count").textContent=n===tools.length?"Showing all "+n+" tools":"Showing "+n+" of "+tools.length;document.querySelector(".nothing").hidden=n>0}
if(f){f.hidden=false;f.addEventListener("input",find);find()}
addEventListener("hashchange",route);route()})()`;
