/** The recorded jobs. `summary` is written by hand and labeled so on the site. */
export const JOBS = [
  {
    id: "unhealthy",
    question: "The recipes site is down. What is wrong, and can you fix it?",
    steps: [
      { tool: "homelab_serviceHealth" },
      { tool: "homelab_containerInspect", args: { service: "recipes" } },
      { tool: "homelab_serviceLogs", args: { service: "recipes", lines: 10 } },
      { tool: "homelab_serviceRestart", args: { service: "recipes", confirm: false } },
      { tool: "homelab_serviceRestart", args: { service: "recipes", confirm: true } },
    ],
    summary:
      "The database restarted at 04:39. The recipes container tried five times to reconnect, gave up, and has answered 503 since. The first restart call only previewed the command. The second, with confirm set to true, ran it, and the container is healthy again.",
  },
  {
    id: "heat",
    question: "Why does the Pi feel slow today? Is it too hot?",
    steps: [
      { tool: "homelab_piStatus" },
      { tool: "homelab_containerInspect", args: { service: "photos" } },
    ],
    summary:
      "Yes. The processor is at 81.9 C and has reached its soft temperature limit, so it is running at 1800 MHz. The photos container is using almost four full cores and has no CPU limit.",
  },
  {
    id: "backup",
    question: "Did last night's backup really run?",
    steps: [
      { tool: "homelab_backupStatus" },
      { tool: "homelab_systemdServices", args: { state: "failed" } },
      { tool: "homelab_journalLogs", args: { unit: "backup.service", lines: 7 } },
    ],
    summary:
      "No. The newest snapshot is four days old. The backup starts every night but stops early, because its script asks for a container called recipes-postgres and the container is now called recipes-db. Correct the name in the script and run the backup again.",
  },
  {
    id: "disk",
    question: "The disk is nearly full. What can I safely clear?",
    steps: [
      { tool: "homelab_diskUsage" },
      { tool: "homelab_dockerPrune", args: { targets: ["images"], confirm: false } },
      { tool: "homelab_dockerPrune", args: { targets: ["images"], confirm: true } },
      { tool: "homelab_diskUsage" },
    ],
    summary:
      "Old container images were holding 21.4 GB. Clearing the unused ones took the disk from 96% full to 77%. Volumes, where the services keep their data, were not touched.",
  },
  {
    id: "blocked",
    question: "Why are the pictures missing on the kitchen tablet?",
    steps: [{ tool: "homelab_adguardQueryLog", args: { search: "recipes-cdn", count: 10 } }],
    summary:
      "The ad blocker is refusing images.recipes-cdn.example because of the rule ||recipes-cdn.example^. Removing that rule, or allowing the address in AdGuard Home, brings the pictures back.",
  },
];
