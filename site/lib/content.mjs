/** Words written by hand. Facts (names, counts, versions, results) come from data.mjs. */
export const REPO = "https://github.com/TMHSDigital/Home-Lab-Developer-Tools";
export const SITE = "https://tmhsdigital.github.io/Home-Lab-Developer-Tools/";
export const PACKAGE = "@tmhs/homelab-mcp";

export const SENTENCE = "Home Lab Developer Tools lets your AI assistant check and repair your home server over SSH.";

export const LEAD = "Ask what is wrong in your own words, and see how the answer was found.";

export const PATHS = [
  { id: "owner", who: "I run a home lab and use an AI assistant", short: "Home lab owner", gets: "See what you can ask, with recorded results" },
  { id: "developer", who: "I know Cursor, Claude Code and MCP", short: "Developer", gets: "Setup, settings and every tool" },
  { id: "new", who: "I am new to home labs", short: "Newcomer", gets: "What to have first, and the words explained" },
];

/**
 * For each recorded step: why it was called, and the lines worth reading.
 * `key` lines must appear word for word in the recording or the build stops.
 */
export const STEPS = {
  unhealthy: [
    { why: "List every container and its health.", key: ["recipes	Up 6 days (unhealthy)", "Containers needing attention: recipes"] },
    { why: "Ask for the details of the one that is failing.", key: ["Health: unhealthy (failing streak 361)", "GET /health: 503 database unavailable"] },
    { why: "Read its log.", key: ["04:39:07 ERROR database connection lost: server closed the connection unexpectedly", "04:39:38 ERROR giving up on the database; restart recipes to try again"] },
    { why: "Preview the fix. Nothing has run yet.", key: ["Preview (nothing was run):", "docker restart -- 'recipes'"] },
    { why: "Run it, after you agree.", key: ["Restarted recipes.", "recipes	Up 2 seconds (healthy)"] },
  ],
  heat: [
    { why: "Read the temperature, clock speed and warning flags.", key: ["81.9 C", "frequency(0)=1800018176 (1800 MHz)", "Soft temperature limit: now YES, since boot YES"] },
    { why: "Look at the busiest container.", key: ["Memory limit: none; CPU limit: none", "Usage now: CPU 371.40%, memory 2.91GiB / 7.87GiB (36.98%)"] },
  ],
  backup: [
    { why: "Check the age of the newest snapshot.", key: ["STALE: latest snapshot 4d old (2026-11-27T02:30:00.000Z, limit 26h)"] },
    { why: "Look for system jobs that failed.", key: ["* backup.service loaded failed failed Nightly restic backup"] },
    { why: "Read what the backup job said at 02:30.", key: ["No such container: recipes-postgres", "database dump failed, stopping before restic"] },
  ],
  disk: [
    { why: "Measure what is using the space.", key: ["/dev/nvme0n1p2  117G  106G  5.4G  96% /", "Images          41        6         27.8GB    21.4GB (76%)"] },
    { why: "Preview the cleanup. Nothing has run yet.", key: ["Preview (nothing was run):", "docker image prune -a -f 2>&1"] },
    { why: "Run it, after you agree.", key: ["Total reclaimed space: 21.4GB"] },
    { why: "Measure again.", key: ["/dev/nvme0n1p2  117G   85G   27G  77% /"] },
  ],
  blocked: [
    { why: "Search the ad blocker's log for the missing address.", key: ["images.recipes-cdn.example A | FilteredBlackList | rule: ||recipes-cdn.example^"] },
  ],
};

export const SYMPTOMS = {
  unhealthy: "A service is down or shows an error",
  heat: "Everything is slow, or the fan never stops",
  backup: "You are not sure the backup ran",
  disk: "The disk is nearly full",
  blocked: "A site or its pictures will not load",
};

/** Questions to try, each with the tools that answer it. */
export const ASKS = [
  ["Is anything wrong this morning?", ["piStatus", "serviceHealth", "alertList", "backupStatus"]],
  ["Which certificates expire this month?", ["certList"]],
  ["Update the dashboards container and tell me what changed.", ["composePull", "composeUp"]],
  ["What is listening on the network, and does the firewall cover it?", ["openPorts", "ufwStatus"]],
  ["Has anyone been trying passwords on my server?", ["fail2banStatus", "journalLogs"]],
  ["Do I need to reboot after the last update?", ["kernelInfo", "aptHistory"]],
  ["Search every container's log for out of memory errors.", ["logSearch"]],
  ["Which of my images have known security problems?", ["containerScan"]],
  ["Give nas.home.example an address on my own network.", ["adguardRewriteSet"]],
  ["Get the photos folder back from last week's backup.", ["backupList", "backupRestore"]],
];

export const SHOPPING = [
  ["A small computer that stays on", "A Raspberry Pi 4 or 5 with 4 GB of memory or more is a good first choice. A spare PC or mini PC running Debian or Ubuntu works too; readings that only a Pi has, such as core voltage, then show N/A."],
  ["The right power supply", "Use one made for your board. A weak one causes odd crashes, and the tools can show you when the voltage has dropped."],
  ["Something to store files on", "A 32 GB memory card is enough to begin. You also need a card reader if your computer has no slot for one. An SSD copes better with a server that writes all day."],
  ["A network cable", "Wi-Fi works, but a cable to your router is steadier."],
  ["A screen and a USB keyboard, once", "You need them for one step, to read the server's fingerprint. A TV works as the screen. A Raspberry Pi 4 or 5 connects to it with a micro HDMI cable."],
  ["A second drive for backups", "Not needed on day one. Get it before you keep anything you would miss."],
  ["The computer you are using now", "It needs Node.js @NODE@ or newer, and an AI assistant that can use MCP servers, such as Claude Code or Cursor."],
];

export const WORDS = [
  ["Home lab", "One or more computers at home that run services for you: photos, backups, ad blocking, movies, recipes."],
  ["Raspberry Pi", "A computer the size of a credit card. It is cheap to buy, uses little power and makes no noise, so people leave it on."],
  ["SSH", "A way to type commands on another computer over the network, with the traffic encrypted."],
  ["SSH key", "A pair of files that replaces a password. The private half stays on your computer. The public half goes on the server."],
  ["Container", "A program packed with everything it needs, so it can be started, stopped or replaced without disturbing the others. Docker is the usual way to run them."],
  ["Compose file", "A text file that lists the containers you want and how they connect, so one command starts them all."],
  ["DNS", "The network's address book. It turns a name like example.com into a number. Ad blockers work by refusing some of the names."],
  ["Reverse proxy", "One front door for all your services. It sends each name to the right container and handles the padlock in the browser."],
  ["Snapshot", "A backup as it was at one moment. You can take back a single file or everything."],
  ["MCP server", "A small program that gives an AI assistant a set of tools. This project is one: it runs on your own computer and reaches your server over SSH."],
];

/** Everyday words a visitor may search for, and the tools they mean. */
export const ALSO = {
  piStatus: "temperature heat hot fan cpu slow power voltage uptime",
  fail2banStatus: "password attack login hacker blocked ip",
  ufwStatus: "port security",
  openPorts: "security network",
  diskUsage: "space storage full sd card ssd",
  dockerPrune: "space storage full clean clear old",
  piReboot: "restart shutdown",
  serviceRestart: "reboot fix broken",
  serviceHealth: "broken down crash container",
  containerInspect: "memory ram crash cpu",
  adguardQueryLog: "blocked ads website",
  adguardFilters: "ads blocklist",
  backupRestore: "recover undo lost files",
  certList: "https ssl padlock expire",
  npmProxyHosts: "domain website address",
  ntfySend: "phone alert message",
  aptUpdate: "upgrade packages security patches",
  aptUpgradable: "updates security patches",
  composePull: "update upgrade image",
  speedtestResults: "internet speed slow",
};
