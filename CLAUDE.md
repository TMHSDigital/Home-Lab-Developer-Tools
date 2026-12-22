<!-- standards-version: 1.10.0 -->

# CLAUDE.md

Project documentation for Claude Code and AI assistants working on this repository.

## Project Overview

Home Lab Developer Tools integrates home lab and Raspberry Pi workflows into AI-assisted development. It includes 22 skills, 11 rules, and a companion MCP server with 62 tools for managing Docker Compose stacks, monitoring, DNS, reverse proxy, networking, backups, disaster recovery, security auditing, logs, notifications, OS management, certificates, multi-node, diagnostics, and system administration via SSH.

**Works with:** Cursor (plugin), Claude Code (terminal and in-editor), and any MCP-compatible client.

This is a monorepo -- the skills, rules, and companion MCP server live in the same repository. The MCP server connects to a Raspberry Pi via SSH to execute commands.

**Version:** 0.33.0
**License:** CC-BY-NC-ND-4.0
**npm:** @tmhs/homelab-mcp
**Author:** TMHSDigital

## Plugin Architecture

```
Home-Lab-Developer-Tools/
  .cursor-plugin/
    plugin.json              # Plugin manifest
  skills/
    <skill-name>/
      SKILL.md               # One skill per directory
  rules/
    <rule-name>.mdc           # Rule files
  mcp-server/
    src/
      index.ts               # MCP server entry point
      tool-registry.ts       # TOOLS map: every tool's register(); index.ts and tests use it
      tools/                 # One file per MCP tool
      utils/
        ssh-api.ts           # SSH connection helpers
        shell.ts             # sh template that builds every remote command, and name schemas
        response.ts          # errorResponse and the TextResult type
        output.ts            # TailBuffer and the truncation marker
        command-guard.ts     # assertCommandSafe patterns
        errors.ts            # Custom error classes
  site/                      # Source of the GitHub Pages site and the README pictures
  docs/                      # Built site (not tracked)
  tests/                     # Python structure tests
```

## Skills (22)

| Skill | Description |
|-------|-------------|
| pi-system-management | Monitor Pi hardware -- temp, throttling, memory, reboots |
| docker-compose-stacks | Manage multi-file Docker Compose deployments |
| service-monitoring | Prometheus, Grafana, Uptime Kuma, alert rules |
| grafana-dashboards | Create, import, and manage Grafana dashboards |
| alerting-rules | Prometheus alerting rules and Alertmanager routing |
| network-configuration | AdGuard DNS, NPM, Tailscale VPN, port management |
| dns-management | AdGuard filters, local DNS records, blocklists |
| reverse-proxy-management | NPM routing, SSL config, access lists |
| backup-recovery | Restic backup config, scheduling, and restore |
| disaster-recovery | Full Pi restore, SD card imaging, Docker volume recovery, migration |
| ssh-management | SSH keys, hardening, tunnels, troubleshooting |
| ansible-workflows | Ansible playbooks for multi-node management |
| security-hardening | UFW, fail2ban, SSH lockdown, container security |
| secrets-management | Vaultwarden, env vars, Docker secrets, credential auditing |
| log-analysis | Structured log querying, journald workflows, container log searching |
| notification-workflows | Ntfy setup, alert routing, notification pipelines |
| os-update-management | Unattended-upgrades, kernel updates, reboot scheduling |
| performance-tuning | Kernel params, swap config, I/O scheduler, GPU memory split |
| certificate-management | Let's Encrypt, self-signed certs, renewal automation, NPM cert integration |
| multi-node-management | Managing fleets, node inventory, parallel operations, cross-node monitoring |
| storage-management | Samba, Syncthing, volumes, disk monitoring |
| troubleshooting | Debug crashes, network issues, hardware problems |

## Rules (11)

| Rule | Scope | Description |
|------|-------|-------------|
| homelab-secrets | Global | Flag hardcoded passwords, IPs, SSH keys |
| compose-arm64 | compose*.yml | Flag arm64 incompatibility, missing healthchecks |
| ssh-safety | Global | Flag dangerous SSH commands |
| yaml-conventions | *.yml, *.yaml | Enforce formatting conventions |
| ansible-best-practices | ansible/**/*.yml | Flag Ansible antipatterns |
| exposed-ports | compose*.yml | Flag services with exposed host ports that should use a proxy |
| backup-coverage | compose*.yml | Flag Docker volumes not covered by any backup job |
| privileged-containers | compose*.yml | Flag containers with elevated privileges or missing security opts |
| weak-credentials | compose*.yml, .env* | Flag default/weak passwords and insecure credential storage |
| resource-limits | compose*.yml | Flag containers without memory or CPU limits |
| inventory-consistency | hosts, inventory*, .env* | Flag nodes in config missing from HOMELAB_NODES registry |

## MCP Tools (62)

All tools connect to the Pi (or any registered node) via SSH. All tools except `homelab_nodeList` accept a `node` parameter to target a specific node from the `HOMELAB_NODES` registry (optional everywhere except `homelab_nodeExec` and `homelab_nodeStatus`, where it is required). The read-only `homelab_nodeStatus`, `homelab_piStatus`, `homelab_serviceHealth`, `homelab_backupStatus`, `homelab_aptUpgradable`, `homelab_certList`, `homelab_diskUsage`, `homelab_ufwStatus`, `homelab_kernelInfo`, `homelab_systemdServices` and `homelab_healthCheck` also accept `node: "all"` to query every node in parallel (`forNodes`/`fanOut` in `utils/fan-out.ts`); state-changing tools stay single-node.

| Tool | Description |
|------|-------------|
| `homelab_piStatus` | CPU temp, memory, disk, uptime, clock, voltage, decoded throttle flags |
| `homelab_piReboot` | Safe reboot with pre-checks (requires confirm=true) |
| `homelab_diskUsage` | Disk usage breakdown by directory |
| `homelab_aptUpdate` | Run apt update, optionally upgrade |
| `homelab_serviceHealth` | Docker container health status |
| `homelab_serviceLogs` | Tail container logs |
| `homelab_serviceRestart` | Restart a container |
| `homelab_containerInspect` | Container state, exit code, OOMKilled, restarts, health log, limits and current usage (never env vars) |
| `homelab_dockerPrune` | Prune dangling or unused images, stopped containers, build cache and networks; never volumes (requires confirm=true) |
| `homelab_composeUp` | Start compose stacks or single `services` |
| `homelab_composeDown` | Stop compose stacks |
| `homelab_composePull` | Pull latest images (stacks or `services`) and report image version changes |
| `homelab_composePs` | List running compose containers |
| `homelab_composeConfig` | Deployed compose config per service (env keys only) with rule findings |
| `homelab_prometheusQuery` | Run a PromQL query; with `start` a range query summarized per series |
| `homelab_grafanaSnapshot` | Export a Grafana dashboard configuration by UID |
| `homelab_grafanaImport` | Import dashboard JSON and return its UID and URL (requires confirm=true) |
| `homelab_uptimeKumaStatus` | Get monitor statuses from an Uptime Kuma status page |
| `homelab_alertList` | List alerts from Alertmanager by state |
| `homelab_alertSilences` | List Alertmanager silences, optionally by state |
| `homelab_alertSilence` | Create a silence for matching alerts or expire one by ID (requires confirm=true) |
| `homelab_speedtestResults` | Get recent Speedtest Tracker results (requires HOMELAB_SPEEDTEST_TOKEN with results:read) |
| `homelab_adguardStats` | AdGuard Home DNS statistics and top blocked domains |
| `homelab_adguardFilters` | List AdGuard filter/blocklists and status |
| `homelab_adguardQueryLog` | Search the AdGuard DNS query log (one line per query) |
| `homelab_adguardFilterToggle` | Enable or disable an AdGuard filter list by URL (requires confirm=true) |
| `homelab_adguardRewrites` | List local DNS rewrite records |
| `homelab_adguardRewriteSet` | Add or delete a DNS rewrite (requires confirm=true) |
| `homelab_npmProxyHosts` | List NPM proxy host configurations |
| `homelab_npmCerts` | List SSL certificates and expiry dates (EXPIRED/EXPIRING/OK verdict) |
| `homelab_networkInfo` | IP addresses, DNS, Tailscale status |
| `homelab_backupStatus` | Check latest restic snapshots with an OK/STALE age verdict |
| `homelab_backupRun` | Trigger restic backup (requires confirm=true) |
| `homelab_backupList` | List all restic snapshots with path, tag, host filtering |
| `homelab_backupRestore` | Restore files from a snapshot (requires confirm=true) |
| `homelab_backupDiff` | Show differences between two restic snapshots |
| `homelab_backupCheck` | Verify restic repository integrity (optional data subset) |
| `homelab_backupForget` | Apply a restic retention policy and prune (dryRun previews; otherwise requires confirm=true) |
| `homelab_volumeBackup` | Back up a Docker volume to restic (requires confirm=true) |
| `homelab_ufwStatus` | List UFW firewall rules and status |
| `homelab_fail2banStatus` | List fail2ban jails, banned IPs, and ban counts |
| `homelab_openPorts` | Scan listening TCP ports and map to processes |
| `homelab_containerScan` | Trivy scan: one image in full, or severity counts for every running image |
| `homelab_journalLogs` | Query systemd journal with unit, priority, and time filters |
| `homelab_logSearch` | Search container logs, including stopped ones, with an extended regex |
| `homelab_ntfySend` | Send a push notification via Ntfy |
| `homelab_ntfyTopics` | List Ntfy topics and recent messages |
| `homelab_aptUpgradable` | List upgradable packages with version details |
| `homelab_aptHistory` | Show dated apt history: install, upgrade, remove, purge, downgrade, reinstall |
| `homelab_kernelInfo` | Kernel version, reboot-required flag, installed kernels, boot parameters, loaded modules |
| `homelab_systemdServices` | List systemd units (all, failed or running), timer schedules, or one unit's status |
| `homelab_systemdControl` | Start, stop, restart, reload, enable or disable a systemd unit (requires confirm=true) |
| `homelab_certCheck` | Check SSL certificate expiry, issuer, and fingerprint (EXPIRED/EXPIRING/OK verdict) |
| `homelab_certRenew` | Trigger Let's Encrypt certificate renewal |
| `homelab_certList` | List all managed certificates from certbot and NPM (EXPIRED/EXPIRING/OK verdict) |
| `homelab_nodeList` | List all managed nodes and connection status |
| `homelab_nodeExec` | Execute a command on a specific node (requires confirm=true) |
| `homelab_nodeStatus` | Get system status for a specific node |
| `homelab_inventorySync` | Discover nodes from Ansible or Tailscale and diff them against HOMELAB_NODES |
| `homelab_healthCheck` | Comprehensive self-test (SSH, Docker, curl, restic, certbot, systemd) |
| `homelab_diagnostics` | Collect debug info bundle (OS, kernel, Docker, memory, disk, network) |
| `homelab_sshTest` | Test SSH connectivity |

The server also registers one MCP resource (`homelab://nodes`, node names and hosts only) and four prompts (`morning-health-check`, `pre-reboot-checklist`, `post-reboot-verify`, `investigate-container`) in `mcp-server/src/resources.ts` and `mcp-server/src/prompts.ts`. Prompts must never perform state-changing actions on their own.

## Development

### MCP server

```bash
cd mcp-server
npm install
npm run build    # Compile TypeScript
npm test         # Run Vitest tests
npm run typecheck  # Type-check sources and test files
npm run dev      # Watch mode with tsx
```

### Structure tests

```bash
pip install -r requirements-test.txt
pytest tests/ -v --tb=short
```

### Plugin development

Cursor loads local plugins from `~/.cursor/plugins/local`, and skips links to folders kept elsewhere, so clone there. This follows Cursor's documentation and has not been tested inside Cursor:

```bash
git clone https://github.com/TMHSDigital/Home-Lab-Developer-Tools.git "$HOME/.cursor/plugins/local/home-lab-developer-tools"
cd "$HOME/.cursor/plugins/local/home-lab-developer-tools/mcp-server"
npm install
npm run build
```

Then run "Developer: Reload Window". The plugin's `mcp.json` starts the server from `mcp-server/dist`, which is why it needs the build.

To load the skills in Claude Code for one session, run `claude --plugin-dir <path to this repository>`.

### Site and README pictures

```bash
node site/build.mjs --out docs      # Needs the server built first; add --publish to refuse draft notes
node site/pictures.mjs              # Redraw assets/readme/*.svg (--check compares only)
node mcp-server/demo/record.mjs     # Record the demo jobs again on the simulated Pi
python scripts/spelling.py --fix    # American spelling
```

### Global install via npm

```bash
npm install -g @tmhs/homelab-mcp
```

## Conventions

- Never use em dashes. Use regular dashes (-) or double dashes (--).
- Never use emojis.
- American spelling everywhere; `tests/test_spelling.py` checks it.
- Tool names follow `homelab_camelCase`.
- Shared parameter names: `since` always uses `sinceSchema` from `utils/since-param.ts` (converted per backend); new tools size their output with `limit` (existing `lines` and `count` stay as they are); `service` is an exact container name.
- Each tool file exports a `register(server)` function that calls `server.registerTool(name, { description, inputSchema, annotations }, handler)` (never the deprecated `server.tool()`). Annotations come from `utils/annotations.ts`: `READ_ONLY`, `changesState(idempotent)`, or `destructive(idempotent)` for confirm-gated tools; `registration.test.ts` enforces them.
- All SSH interaction goes through `execSSH()` from `utils/ssh-api.ts`.
- Commands are built only with the `sh` template from `utils/shell.ts`, which turns every value into one quoted word: ``sh`docker logs -- ${service}` ``. Never put a value inside quotes in the template. `execSSH()` refuses plain strings, and `shell.test.ts` and `argument-quoting.test.ts` fail when a tool builds a command another way. Put `--` before names, or use `--option=${value}`, so a value cannot be read as an option.
- Never put a credential or a request body in a command: use `curlRequest()` from `utils/service-http.ts`, or `command.withInput(data, note)`. `credentials.test.ts` sweeps every tool. `tool-registry.ts` passes every result through `redact()` from `utils/secrets.ts`.
- Names and paths have strict schemas in `utils/shell.ts` (`containerSchema`, `snapshotSchema`, `nodePathSchema`, `lineSchema`); use them instead of a bare `z.string()`.
- Skills use kebab-case directory names with YAML frontmatter (`name`, `description`, `tools`).
- Rules use kebab-case filenames with `description` and `alwaysApply` frontmatter.

## Security

- Tools that change running state require `confirm=true`: `homelab_piReboot`, `homelab_backupRun`, `homelab_backupRestore`, `homelab_volumeBackup`, `homelab_certRenew`, `homelab_nodeExec`, `homelab_serviceRestart`, `homelab_composeUp`, `homelab_composeDown`, `homelab_adguardFilterToggle`, `homelab_adguardRewriteSet`, `homelab_alertSilence`, `homelab_systemdControl`, `homelab_grafanaImport`, `homelab_dockerPrune`, `homelab_backupForget` (except `dryRun=true`), and `homelab_aptUpdate` when `upgrade=true`. Use the shared `confirmParam` and `confirmCancelled` helpers from `utils/confirm-param.ts`; pass `confirmCancelled` a preview (`node` plus a lazy `commands` builder) so a call with `confirm: false` shows the target node and the masked command it would run, and runs nothing. `confirm` is a required boolean, so a call that omits it fails input validation (aptUpdate is the exception: there `confirm` is optional).
- `execSSH()` runs `assertCommandSafe()` before opening any SSH connection. This parses the command and blocks catastrophic ones (`rm -rf /`, `mkfs` on block devices, fork bombs, `poweroff`, etc.); it is a best-effort net, never the reason a value is safe. Override with `HOMELAB_ALLOW_DANGEROUS_COMMANDS=true`.
- `execSSH()` verifies the node's host key before login (`utils/host-key.ts`): a pin (`HOMELAB_PI_HOST_KEY`, `hostKey` in `HOMELAB_NODES`) or, without one, known_hosts (`HOMELAB_KNOWN_HOSTS` or the standard files). Anything else is refused with `SSHHostKeyError`. Never accept or save a key automatically, and never add a setting that turns the check off.
- `HOMELAB_DRY_RUN=true` makes `execSSH` throw a `DryRunError` (from `utils/errors.ts`) describing the command instead of connecting; `errorResponse` turns it into a normal result, so tools never parse the plan as output. Multi-step tools stop at their first command. The command guard still runs in dry-run mode.
- No personal SSH usernames, hostnames, or key names in code or docs. Use `pi` / `raspberrypi.local` / `~/.ssh/id_ed25519` as generic defaults.

## Release Hygiene

Versions are never edited by hand: `release.yml` bumps the one shared version in `.cursor-plugin/plugin.json`, `mcp-server/package.json` and `mcp-server/package-lock.json` (the server reads its version from `package.json` at runtime), and the release doc sync updates the `Version` field above. A change that ships only needs:

| File | What to update |
|------|----------------|
| `CHANGELOG.md` | A line under `[Unreleased]`; `release.yml` moves it under the new version |
| `CLAUDE.md`, `mcp-server/README.md` | Table rows for new tools (skills and rules: `CLAUDE.md` only) |
| `mcp-tools.json` | Generated: add the tool's category to `TOOL_CATEGORIES` in `mcp-server/src/manifest.ts`, then `npm run gen:manifest` |
| Tool, skill and rule counts | `.cursor-plugin/plugin.json` and `mcp-server/package.json` descriptions, README repository list and "All N tools" link, `CLAUDE.md`, `mcp-server/README.md`, `AGENTS.md`, `site.json` |
| `ROADMAP.md` | Move finished items from Planned to the shipped version |
| GitHub repo About | Counts in the description (`gh repo edit --description "..."`), after the release |

`registration.test.ts` fails when a tool is missing from a table or a count is wrong in any of those files.

Checklist before pushing a change that ships:

1. All new tools listed in `mcp-server/src/tool-registry.ts` (index.ts registers everything in it)
2. All new tools have input validation tests
3. All new skills have SKILL.md with required frontmatter and sections
4. All new rules have .mdc with required frontmatter
5. Structure tests pass (`pytest tests/ -v`)
6. MCP server builds and tests pass (`npm run build && npm test`)
7. CHANGELOG.md `[Unreleased]` entry added
8. If dependencies changed, regenerate `package-lock.json` (`cd mcp-server && npm install`) and commit it

Publishing pipeline (fully automated):

1. Every push to `main` triggers `release.yml`. It releases only when shipped files (`mcp-server/` outside tests, `skills/`, `rules/`, `.cursor-plugin/`) changed since the last tag, and only after the build, Vitest and structure tests pass. The next version comes from commit messages (`feat:` = minor; `!` after any type, such as `feat!:`, or a `BREAKING CHANGE:` footer = major; anything else = patch)
2. `release.yml` bumps the version in `.cursor-plugin/plugin.json`, `mcp-server/package.json` and `mcp-server/package-lock.json` (one shared version; `index.ts` reads it from `package.json`), syncs release docs, pushes the commit and tag atomically, creates the GitHub Release, then dispatches `publish.yml`
3. `publish.yml` builds, tests, and publishes to npm via trusted publishing (OIDC, no `NPM_TOKEN`); the npm trusted publisher is bound to this filename, so publishing must stay in `publish.yml`
4. Never create tags, releases, or npm publishes manually

## Home Lab Context

The target environment is a Raspberry Pi 5 running:
- 13 Docker containers (Prometheus, Grafana, AdGuard, NPM, Portainer, Homepage, Uptime Kuma, Vaultwarden, Ntfy, Syncthing, Code Server, Stirling PDF, Speedtest Tracker)
- Native services: Cockpit (:9090), Samba (:445), node_exporter (:9100)
- Docker Compose stacks at `/opt/homelab/docker/` split into: base, monitoring, network, apps, security, storage, tools
- Restic backups via systemd timer
- Management from Windows via SSH and PowerShell
