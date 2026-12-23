# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Log search limits matches across containers and names omitted or shortened results (#255).

## [0.33.2] - 2026-12-23

### Changed

- Tools return at most 128 KiB by default instead of 1 MiB, and calls with `node: "all"` divide that between the nodes (#190, #254 by @laozhej). `HOMELAB_MAX_OUTPUT_BYTES` raises it. Tools still read up to 1 MiB, so they can summarize a long reply, and credentials are hidden before the cut.

### Fixed

- Very long one-line replies, and replies cut by a low `HOMELAB_MAX_OUTPUT_BYTES`, are now filtered for credentials before they are cut. Before, the end of a password could remain visible when the cut fell inside it.

## [0.33.1] - 2026-12-23

### Changed

- New GitHub Pages site, built from this repository by `site/build.mjs`: a manual with a chapter each for home lab owners, developers and newcomers. Tools, parameters, skills, rules and settings are read from the project itself. Old links such as `#install` still work.
- New README and npm page, with drawings made by `site/pictures.mjs` in light, dark and phone versions, and a short recorded repair.
- American spelling throughout the documentation and the server's messages, checked by `scripts/spelling.py`.

### Fixed

- The npm README lists `HOMELAB_PI_HOST_KEY`, `HOMELAB_KNOWN_HOSTS` and `hostKey`, and explains the first connection and what to do about an unknown or changed host key.
- Install instructions: the Claude Code command registers the server for every folder, the Cursor block names its transport, and the Cursor plugin is cloned into `~/.cursor/plugins/local` instead of being linked.

### Added

- `mcp-server/demo`: a simulated Pi and a recorder for the examples on the site. It uses made-up names and needs no real server.
- Checks that stop a release or a Pages deploy while a draft note is left in the text.

## [0.33.0] - 2026-12-22

### Changed

- **Action may be needed:** the server now checks each node's SSH host key before logging in, and refuses a key that is unknown or has changed. Nothing changes if this computer's `known_hosts` file already has the node under the same name or address. Otherwise run `ssh user@host` once and compare the fingerprint, or set the new `HOMELAB_PI_HOST_KEY` (per node: `hostKey` in `HOMELAB_NODES`). `HOMELAB_KNOWN_HOSTS` selects another known_hosts file. See `SECURITY.md`.
- Every remote command is built by one template that passes each value as a single argument, so names and paths with spaces, quotes or other scripts work everywhere.
- Container names, snapshot IDs, unit names, certificate names, jail names and paths are checked before anything is sent. `homelab_diskUsage` takes one absolute or `~/` path; several paths or wildcards in one string are no longer expanded.
- `homelab_ntfySend` sends any message text exactly as written, including text that starts with `@`; `title` and `tags` are single lines. `homelab_grafanaSnapshot` accepts dashboard UIDs only.
- Service credentials and request bodies travel on standard input instead of on the command line, so other users of the node cannot see them in its process list. A `HOMELAB_BACKUP_REPO` URL that contains a password is passed to restic through its environment.
- Every tool result, error, preview and dry run hides the configured passwords and tokens, also when they are encoded. Dry runs describe a command's input without showing credentials.
- Errors about `HOMELAB_NODES` name the line and column of the problem without quoting the setting. A private key pasted into `HOMELAB_PI_KEY_PATH` gets a clear error that does not repeat it.
- The runtime command guard reads commands as a shell does, so it recognizes other spellings of the commands it refuses (split options, `shutdown now`, `sh -c`) and deleting system directories, and no longer refuses text that only mentions them or harmless uses such as `dd ... of=/dev/null`.
- `homelab_composeUp`, `homelab_composeDown` and `homelab_composePull` accept `stacks` inside `HOMELAB_COMPOSE_DIR` or listed in `HOMELAB_COMPOSE_FILES`; a file that is not listed must end in `.yml` or `.yaml`.
- `homelab_backupRestore` takes an absolute or `~/` path as `target`; `~/` now means the SSH user's home directory.

## [0.32.1] - 2026-12-21

### Changed

- `homelab_containerScan` without `image` returns one line per running image with counts per severity instead of a full Trivy table per image; a named image still gets the full table. `image` must now be an image reference and is shell-quoted (part of #190).
- `homelab_adguardQueryLog` returns one compact line per query (time, client, query, result, rule, upstream, elapsed) instead of AdGuard's raw JSON; `raw: true` returns the JSON (part of #190).
- `homelab_inventorySync` parses `tailscale status --json` and `ansible-inventory --list` (or an INI inventory) and compares the hosts with `HOMELAB_NODES`: matched, missing from the registry, and registry nodes not found, plus a ready-to-paste `HOMELAB_NODES` fragment with placeholder `user` and `keyPath`. It stays read-only (#215).

### Tests

- Handler tests parse arguments with each tool's input schema, as the server does, and a dry-run sweep checks that no tool plans a command containing `undefined` (#195).
- The compose stack and restic scripts run under `sh` with stub binaries instead of being checked by substring (#196).
- `errorResponse` moved to `utils/response.ts`, output buffering to `utils/output.ts` (one shared `TRUNCATION_MARKER`) and the command guard to `utils/command-guard.ts`; `ssh-api.ts` re-exports them. Tools import `errorResponse` from `response.ts`, and tests share one capture helper (#209).
- `mcp-tools.json`, which the Pages site renders, is generated from the tools' own descriptions (`npm run gen:manifest`, categories in `src/manifest.ts`); a test fails when it is stale. The always-passing tool-count check in `test_plugin_manifest.py` is gone (part of #193).

## [0.32.0] - 2026-12-21

### Added

- `homelab_containerInspect` explains why a container is down or restarting: state, exit code, OOMKilled, restart count and policy, the last healthcheck results, memory and CPU limits, current usage and image. It never returns environment variables. The investigate-container prompt and troubleshooting skill call it (#184).
- `homelab_dockerPrune` reclaims space from dangling or unused images, stopped containers, build cache and unused networks, optionally only items older than `until`. It never prunes volumes and requires `confirm: true`; the storage-management skill uses it instead of `docker system prune --volumes` (#202).
- `homelab_backupForget` applies a restic retention policy (`keepLast`, `keepDaily`, `keepWeekly`, `keepMonthly`, `keepYearly`, optional `tag` and `host`) and prunes. `dryRun: true` lists what would go; otherwise it requires `confirm: true`. A call with no keep rule is refused (#203).
- `homelab_prometheusQuery` runs range queries: `start` (e.g. `24h` or an ISO date), optional `end` and `step` (default about 60 points, at most 11000). Results are summarized per series as min, max, avg and last with the first and last sample times; `summarize: false` returns every sample (#204).
- `homelab_composePull` and `homelab_composeUp` take `services` to pull or recreate single services; every name is checked against `docker compose config --services` first. `homelab_composePull` now reports which images changed, with the old and new `org.opencontainers.image.version` label or image ID, so the agent can tell whether a recreate is needed (#185).
- `homelab_composeConfig` audits the compose config deployed on the node: per service image, ports, volumes, privileges, restart policy, healthcheck, limits, logging and environment keys (values never shown), plus findings from the compose rules (no memory limit, no healthcheck, privileged, host networking, ports on all interfaces, `:latest`, weak-looking credentials) (#205).

## [0.31.1] - 2026-12-21

### Fixed

- `homelab_backupList` reduces the snapshot list on the node (newest `count` with the summary fields, via python3 when present), so a repository with thousands of snapshots no longer overflows `HOMELAB_MAX_OUTPUT_BYTES`; the header still reports the total. Its `path`, `tag` and `host` filters are now shell-quoted (#191).
- `homelab_logSearch` over all containers searches them in parallel (one per CPU core) and prints each container's matches as one section in container order. The log-analysis skill explains `max-size` log rotation (#208).

### Changed

- `lines` on `homelab_serviceLogs`, `homelab_journalLogs` and `homelab_logSearch` is capped at 1000 (was 5000), so one call stays within a client's context (part of #190).

## [0.31.0] - 2026-12-21

### Added

- `homelab_certList`, `homelab_npmCerts` and `homelab_certCheck` lead with an EXPIRED/EXPIRING/OK line per certificate, soonest first, with days left and a summary count; `warnDays` (default 21) sets the EXPIRING window. `homelab_certCheck` validates and quotes the domain (#201).
- `homelab_systemdServices` takes `state` (`failed`, `running` or `all`), lists timers with their next and last run (`systemctl list-timers`), and accepts `node: "all"`. The pre-reboot, post-reboot and fleet morning prompts ask it for failed units (#216).

### Changed

- One shell-quoting helper (`utils/shell.ts`) replaces seven copies; no tool imports another tool's module; `homelab_diagnostics` uses the shared section runner, so a failing section prints its output and exit status like the other status tools. `homelab_ntfySend` validates the topic and quotes the title, priority and tags headers, and `homelab_systemdServices` validates unit names (#192).
- In `node: "all"` results, a failing node's section keeps its Suggestion line (for example which `HOMELAB_NODES` entry to fix) (#210).
- New tests: `fan-out.ts` against the real node registry (#210), and the command guard running before connecting or reading the key outside dry-run (#194).

### Fixed

- `HOMELAB_COMPOSE_DIR`, `HOMELAB_ANSIBLE_INVENTORY` and `HOMELAB_BACKUP_SCRIPT` share one path check that names the setting, and are quoted in every command. `homelab_volumeBackup` validates the volume name, resolves its mountpoint with `docker volume inspect` (following a relocated Docker data-root) and reports a missing volume by name (#206).

## [0.30.0] - 2026-12-21

### Added

- `homelab_kernelInfo` reports whether a reboot is required (the `/var/run/reboot-required` flag and the packages that set it) and lists installed kernels next to the running release. The os-update-management skill and the `pre-reboot-checklist` prompt now use these sections instead of claiming kernelInfo compares running and installed kernels (#199).

### Changed

- Every workflow action is pinned to a full commit SHA with a version comment (#231).
- `@types/node` is pinned to Node 22, the declared minimum, and dependency review fails on runtime dependencies outside a permissive license allow list (#213).

### Fixed

- `execSSH` treats a channel that closes without an exit status (a dropped connection, a reboot mid-command) as a failure carrying the partial output, instead of reporting success (#186).
- The command guard refuses power-off commands only in command position or as a `systemctl` verb, so tool arguments such as an ntfy message "NAS will halt", an AdGuard search for "poweroff", `systemd-poweroff.service` or a silence comment no longer trip it (#188).
- `homelab_logSearch` uses extended regex, so `OOM|killed` matches either word, and the all-containers mode searches stopped containers too (#189).
- Skills no longer send the agent to `homelab_networkInfo` for ports, firewall state or routing it never returns: network-configuration, security-hardening, ssh-management and troubleshooting use `homelab_openPorts` and `homelab_ufwStatus`, the networkInfo description says what it returns, the Docker iptables setting is correct, and the network stack layout matches docker-compose-stacks (#198).
- Backup skills and the backup-coverage rule describe what `homelab_backupStatus` returns, restore with `homelab_backupRestore` and stop Vaultwarden's real stack (`compose.apps.yml`), and use MCP parameters instead of CLI flags (#200).
- README and ROADMAP roadmap tables, highlights and counts now run through v0.29.0 and 58 tools (#225).
- The docs site's Cursor config example uses `raspberrypi.local` and `~/.ssh/id_ed25519`, matching the README (#227).
- Docs drift: multi-node skill describes the `node` parameter and invalid `HOMELAB_NODES` correctly, pi-system-management shows the piReboot confirm preview, AGENTS.md lists `release.yml` and `drift-check.yml` and the required `tools:` key, and the README marks `homelab_nodeExec` as confirm-gated (#214).

## [0.29.2] - 2026-12-21

### Fixed

- A devDependency or lockfile-only change on main no longer publishes a release; a runtime dependency change still does (#212).
- SSH connection and authentication errors name the failing `user@host`, and for a `HOMELAB_NODES` node point at that node's entry instead of the `HOMELAB_PI_*` settings (#207).
- `homelab_aptHistory` prefixes each entry with its transaction's `Start-Date` and includes `Purge`, `Downgrade` and `Reinstall` operations (#222).
- Structure tests check that every skill's `tools` frontmatter and every `homelab_*` name in a skill body is a real tool, and drop two substring tests that could not fail (#211).
- `MCP Server CI` runs on every PR, and the release workflow runs its build and tests on every push to main, so docs-only changes that break the doc assertions fail (#197).
- `homelab_prometheusQuery` applies `limit` only to vector and matrix results, so scalar and string results keep their value (#223).
- The stale workflow no longer marks or closes pull requests, so Dependabot updates stay open, and its exempt lists no longer name labels the repo lacks (#230).
- Every workflow job has a 30-minute timeout, and the link check fails on broken links and holds only `contents: read` instead of an unused `issues: write` (#234).

## [0.29.1] - 2026-12-21

### Changed

- Handler tests share an SSH mock that preserves real node configuration, timeouts and error formatting, resets replies between tests, and covers every registered tool. Removed the unused `checkSSHAvailable` wrapper.
- `homelab_speedtestResults` has needed `HOMELAB_SPEEDTEST_TOKEN` with the `results:read` permission since 0.28.1. README.md, CLAUDE.md and mcp-tools.json now say so; set the token when upgrading from 0.28.0 or earlier (#224).

### Fixed

- `homelab_aptUpgradable` reports "All packages are up to date." on a node with nothing to upgrade instead of failing with "Command exited with code 1" (#183).
- `homelab_serviceRestart` reads the status of the exact container name, including a stopped container (it matched substrings without `docker ps -a`, so `grafana` also listed `grafana-renderer` and a container that exited after the restart showed no row). A restarted container that is not running, or is missing, is now reported as an error. The exact-name filter is shared with `homelab_serviceHealth` (#187).
- Remove the duplicate GitHub release badge from the README (#235).
- `homelab_uptimeKumaStatus` is described as reading one Uptime Kuma status page, not all monitors, and its result names the status page it read (#226).
- `.github/release-drafter.yml` uses only labels that exist in the repository and no longer sets its own version resolver; `release.yml` picks versions from commit messages (#233).

## [0.29.0] - 2026-12-21

### Added

- `homelab_grafanaImport`: confirm-gated dashboard import from raw JSON or `homelab_grafanaSnapshot` exports, with a 1 MiB UTF-8 input limit, folder selection, opt-in overwrite, SSH stdin transport, and UID/URL results.

### Fixed

- Quote Grafana credentials safely when they contain apostrophes or shell metacharacters.

## [0.28.2] - 2026-12-13

### Fixed

- Run read-only SSH end-to-end tests against an isolated OpenSSH container on every pull request. Give live-Pi tests explicit 60-second timeouts, limit their disk probe to `/var/log`, and report missing Pi configuration on manual workflow dispatch.

## [0.28.1] - 2026-12-08

### Fixed

- `homelab_speedtestResults` now uses Speedtest Tracker's paginated results API so `count` controls the number of recent results, newest first. Set `HOMELAB_SPEEDTEST_TOKEN` to an API token with `results:read` permission; per-node token overrides are supported.

## [0.28.0] - 2026-11-26

### Added

- `homelab_adguardRewrites` lists local DNS records and `homelab_adguardRewriteSet` adds or deletes a validated domain/answer pair with a confirmation preview. Both use per-node AdGuard credentials and port settings; the DNS management skill now uses these tools.

### Fixed

- Integration tests load tool modules before test execution and reset mock implementations and queued results between tests to prevent cold-import timeouts and cascading failures.
- AdGuard basic-auth credentials containing single quotes are shell-quoted safely and remain masked in confirmation previews.

## [0.27.4] - 2026-11-19

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.27.4) for details.

## [0.27.3] - 2026-11-19

### Changed

- `since` uses one format everywhere (`30m`, `24h`, `7d` or an ISO date): `homelab_journalLogs` and `homelab_ntfyTopics` now validate it like the log tools and convert it for journalctl and ntfy. Free-form journalctl values such as "1 hour ago" are no longer accepted.
- `homelab_serviceHealth` with `service` matches the exact container name (it matched substrings, so `grafana` also listed `grafana-renderer`).
- `homelab_adguardFilterToggle` reports an unexpected AdGuard status response instead of failing obscurely, and `homelab_certList` reports an oversized NPM response instead of returning cut JSON.

## [0.27.2] - 2026-11-19

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.27.2) for details.

## [0.27.1] - 2026-11-19

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.27.1) for details.

## [0.27.0] - 2026-11-19

### Added

- `post-reboot-verify` prompt: a read-only check that a node came back after a reboot (SSH retries, container comparison, failed units, uptime and throttle flags). `homelab_piReboot` now lists the containers that were running before the reboot so the prompt can compare.

## [0.26.2] - 2026-11-19

### Changed

- `homelab_npmProxyHosts` and `homelab_npmCerts` log in to Nginx Proxy Manager and run their query in one SSH round trip instead of two (`homelab_certList`: two instead of three). A login response without a token now gives an error naming `HOMELAB_NPM_EMAIL` and `HOMELAB_NPM_PASSWORD`, and passwords containing quotes are passed intact.

## [0.26.1] - 2026-11-19

### Fixed

- `HOMELAB_NODES` entries named `default` or `all` are rejected with a configuration error instead of being silently shadowed (listed twice, probed on the wrong host, or unreachable through fan-out).

## [0.26.0] - 2026-11-19

### Added

- `node: "all"` also works on `homelab_backupStatus`, `homelab_aptUpgradable`, `homelab_certList`, `homelab_diskUsage`, `homelab_ufwStatus`, `homelab_kernelInfo` and `homelab_healthCheck`, returning one section per node. The `morning-health-check` prompt with `node: "all"` checks the whole fleet.

## [0.25.0] - 2026-11-19

### Changed

- `homelab_piStatus` reports the ARM clock (with MHz) and core voltage, and decodes the `get_throttled` value into readable lines (under-voltage, frequency capping, throttling, soft temperature limit; now and since boot). Non-Pi nodes show `N/A`.

## [0.24.8] - 2026-11-19

### Fixed

- The troubleshooting skill no longer restarts native systemd services (Cockpit, Samba, node_exporter) with `homelab_serviceRestart`, which runs `docker restart`: it uses `homelab_systemdServices`, `homelab_journalLogs` and `homelab_systemdControl`, checks container state with `homelab_serviceHealth` (which includes exited containers), and starts triage with `homelab_healthCheck` and `homelab_diagnostics`.

## [0.24.7] - 2026-11-19

### Changed

- `homelab_backupDiff` lists at most `limit` changed paths (default 100, 0 for statistics only) followed by restic's statistics and a note on how many paths were omitted, and allows 5 minutes instead of 30 seconds.

## [0.24.6] - 2026-11-19

### Changed

- `homelab_uptimeKumaStatus` returns one line per monitor (name, latest status, last check, ping, 24h uptime; problems first) instead of the raw status-page body with about 100 heartbeats per monitor, and reports an oversized response instead of returning cut JSON. The new `beats` parameter adds a short status history.

## [0.24.5] - 2026-11-19

### Fixed

- `homelab_piStatus`, `homelab_nodeStatus`, `homelab_networkInfo`, `homelab_diskUsage` and `homelab_kernelInfo` run each section independently: a failing probe (no default route, a stale network mount, Tailscale logged out) shows its own output and exit status instead of stopping the rest and failing the tool. Non-Pi nodes show `N/A` for the CPU temperature, and `homelab_inventorySync` tells an unreadable inventory from a missing one and a stopped Tailscale from a missing one.

## [0.24.4] - 2026-11-19

### Fixed

- `HOMELAB_DRY_RUN` no longer produces false results: `execSSH` raises a typed `DryRunError` instead of returning a description as if it were output, so `homelab_sshTest` no longer reports OK, `homelab_piReboot` no longer reports a sent reboot, and the NPM and AdGuard tools no longer report authentication errors. Every tool returns the command it would run; multi-step tools stop at the first one, `homelab_nodeList` shows nodes as not probed, and `node: "all"` shows each node's plan.

## [0.24.3] - 2026-11-19

### Fixed

- `homelab_composePull` with `stacks` no longer requires `compose.base.yml`: it uses the same project file resolution and stack-name validation as `homelab_composeUp` and pulls only the services of the requested stacks.

## [0.24.2] - 2026-11-19

### Fixed

- `homelab_logSearch` with `service` returns an error naming the container when it does not exist, instead of reporting "No matches found".

## [0.24.1] - 2026-11-19

### Fixed

- `homelab_prometheusQuery` and `homelab_adguardQueryLog` percent-encode `'`, `(`, `)`, `!` and `*` in query values, so PromQL with single-quoted strings such as `up{job='node'}` and searches containing quotes reach the service intact.

## [0.24.0] - 2026-11-19

### Added

- `homelab_systemdControl` starts, stops, restarts, reloads, enables or disables a native systemd unit (requires confirm=true), validates the unit name, refuses to stop or disable the SSH unit, and reports whether the unit is active and enabled afterward. The security-hardening, storage-management and ansible-workflows skills use it instead of free-form `systemctl` commands through `homelab_nodeExec`.

## [0.23.0] - 2026-11-19

### Added

- `homelab_backupCheck` verifies restic repository integrity with `restic check`, optionally reading a subset of the data (`readDataSubset`, e.g. `5%`), using the repository password settings and a long timeout.

### Changed

- `homelab_backupStatus` starts with an `OK` or `STALE` verdict computed from the newest snapshot's age (`maxAgeHours`, default 26) and lists snapshots as compact one-line entries. The morning-health-check and pre-reboot-checklist prompts use the verdict.

## [0.22.2] - 2026-11-18

The changes below shipped across 0.17.1 to 0.22.2 and were not sorted by version at the time. See the [GitHub releases](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases) for each version's notes.

### Added

- Every tool now declares MCP tool annotations: read-only tools set `readOnlyHint`, the confirm-gated tools set `destructiveHint` (with `idempotentHint`), and `homelab_composePull` and `homelab_ntfySend` are marked as state-changing but not destructive, so clients can auto-approve reads and warn before destructive calls. Tools are registered with `registerTool` instead of the deprecated `server.tool()`.
- `node: "all"` on `homelab_nodeStatus`, `homelab_piStatus` and `homelab_serviceHealth` queries every registered node in parallel and returns one section per node, with per-node errors for offline nodes.
- `HOMELAB_BACKUP_SCRIPT` (per-node overridable) sets the script `homelab_backupRun` runs; default `/opt/backup/backup.sh`.
- `homelab_alertSilences` lists Alertmanager silences (optionally by state), and `homelab_alertSilence` creates a silence from label matchers, a duration and a comment, or expires one by ID (requires confirm=true). The alerting-rules skill and the pre-reboot-checklist prompt use them for maintenance windows.
- Confirm-gated tools called without `confirm: true` now return a preview instead of only "canceled": the target node and host, the command they would run (credentials masked), whether the command guard would block it, and any extra steps. Nothing is executed.
- Configurable SSH port: `HOMELAB_PI_PORT` for the default node and an optional `port` in `HOMELAB_NODES` entries (default 22, validated 1-65535). `homelab_sshTest` and `homelab_nodeList` show the port.

### Changed

- The MCP server is now built with TypeScript 7 (from 6). The emitted JavaScript and type declarations are unchanged.
- Node.js 22.12 or newer is now required (Node 20 reached end of life on 2026-04-30). CI tests Node 22 and 24.
- Releases now wait for the build and all tests to pass, and pushes that change only docs, tests or CI no longer publish a new version.
- `homelab_backupList` returns the newest `count` snapshots (default 20, max 200) as compact one-line entries instead of restic's full JSON. `homelab_prometheusQuery` returns at most `limit` series (default 100). JSON tools report a response that exceeded `HOMELAB_MAX_OUTPUT_BYTES` instead of returning cut, invalid JSON.

### Fixed

- `homelab_logSearch` no longer trips the command guard when the search text contains words like "poweroff" or "halt"; the pattern is passed to grep as data.
- `homelab_certRenew` with `domain` renews only when the certificate is due; the new `force` flag reissues it (mind the Let's Encrypt duplicate-certificate limit).
- `homelab_inventorySync` honors a per-node `HOMELAB_ANSIBLE_INVENTORY` from `HOMELAB_NODES`.
- Restic tools (`homelab_backupStatus`, `homelab_backupList`, `homelab_backupDiff`, `homelab_backupRestore`, `homelab_volumeBackup`) now get the repository password under sudo: they source `/etc/restic-env` (`HOMELAB_RESTIC_ENV_FILE`) when it exists and pass `HOMELAB_RESTIC_PASSWORD_FILE` as `--password-file`. Password failures name these settings.
- `homelab_composeUp` and `homelab_composeDown` with `stacks` now act only on the services of the named files. Updating one stack no longer removes other stacks' containers as orphans, and stopping one stack no longer stops base services.
- `homelab_serviceHealth` now includes stopped containers, flags non-running or unhealthy containers, and reports empty selections instead of claiming they are healthy.
- Failed SSH commands now retain diagnostics redirected to stdout. Inactive systemd units return their status, and certificate retrieval failures include a clear explanation and the command output.

## [0.22.1] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.22.1) for details.

## [0.22.0] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.22.0) for details.

## [0.21.1] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.21.1) for details.

## [0.21.0] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.21.0) for details.

## [0.20.3] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.20.3) for details.

## [0.20.2] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.20.2) for details.

## [0.20.1] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.20.1) for details.

## [0.20.0] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.20.0) for details.

## [0.19.0] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.19.0) for details.

## [0.18.0] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.18.0) for details.

## [0.17.6] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.6) for details.

## [0.17.5] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.5) for details.

## [0.17.4] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.4) for details.

## [0.17.3] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.3) for details.

## [0.17.2] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.2) for details.

## [0.17.1] - 2026-11-18

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.1) for details.

## [0.17.0] - 2026-11-03

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.17.0) for details.

## [0.16.1] - 2026-11-03

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.16.1) for details.

## [0.16.0] - 2026-11-03

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.16.0) for details.

## [0.15.4] - 2026-11-03

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.15.4) for details.

## [0.15.3] - 2026-11-03

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.15.3) for details.

## [0.15.2] - 2026-05-24

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.15.2) for details.

## [0.15.1] - 2026-05-22

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.15.1) for details.

## [0.15.0] - 2026-05-22

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.15.0) for details.

## [0.14.0] - 2026-05-22

### Added

- Runtime command safety guard in `execSSH` -- blocks catastrophic patterns (`rm -rf /`, `mkfs` on block devices, `dd` to block devices, fork bomb, `chmod -R 777 /`, curl/wget pipe to shell, `poweroff`/`halt`/`shutdown -h`) before opening an SSH connection. Override with `HOMELAB_ALLOW_DANGEROUS_COMMANDS=true`.
- `HOMELAB_DRY_RUN` mode -- when set, `execSSH` returns a description string without connecting. Unsafe commands are still rejected in dry-run mode.
- `UnsafeCommandError` class in `utils/errors.ts` for runtime guard rejections.
- Shared `confirmParam` and `confirmCancelled` helpers in `utils/confirm-param.ts` consumed by all confirm-gated tools.
- `mcp-server/src/utils/__tests__/ssh-guard.test.ts` -- unit tests for the command guard and dry-run mode using the real module (no mock).

### Changed

- `homelab_serviceRestart`, `homelab_composeUp`, and `homelab_composeDown` now require `confirm=true` to proceed. Calls without it return a cancellation message and make no changes.
- Default SSH host changed from personal hostname to generic `raspberrypi.local`; default user changed from personal username to `pi`. Override via `HOMELAB_PI_HOST` and `HOMELAB_PI_USER`.
- All confirm-gated tools now use the shared `confirmParam`/`confirmCancelled` helpers for consistent messaging (standardizes "aborted" -> "canceled" in `certRenew` and `nodeExec`).
- `composePull` remains ungated (pull only downloads images, does not change running state).

## [0.13.3] - 2026-05-22

### Changed

- Structure test requirement raised to PyYAML 6.0.3 or newer.

## [0.13.2] - 2026-04-26

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.13.2) for details.

## [0.13.1] - 2026-04-25

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.13.1) for details.

## [0.13.0] - 2026-04-25

See [release notes](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.13.0) for details.

## [0.12.1] - 2026-04-24

### Added

- `standards-version` frontmatter on every skill and rule.

## [0.12.0] - 2026-04-09

### Changed

- `publish.yml` publishes to npm with trusted publishing (OIDC) instead of an `NPM_TOKEN` secret.
- GitHub Pages site rebuilt with font preloads, and `site.json` install steps include a copyable MCP config.

## [0.11.0] - 2026-04-08

### Added

- GitHub Pages site generated from `site.json`, `mcp-tools.json`, skills and rules by the shared site template, with dark/light mode, collapsible skill, rule and install sections, and a logo.
- `AGENTS.md` with guidance for AI coding agents working on the repository.

## [0.10.0] - 2026-04-05

### Added

- 2 new MCP tools for testing and diagnostics
  - `homelab_healthCheck` -- comprehensive self-test (SSH, Docker, curl, restic, certbot, systemd)
  - `homelab_diagnostics` -- collect debug info bundle (OS, kernel, Docker, memory, disk, network)
- Integration tests with mocked SSH -- first tests covering actual tool handler logic
- E2E test suite gated behind `HOMELAB_TEST_PI=true` env var for live Pi testing
- `.github/workflows/e2e.yml` CI workflow for manual/scheduled E2E runs against a real Pi
- Input validation tests for both new tools

## [0.9.0] - 2026-04-05

### Added

- 4 new MCP tools for multi-node management
  - `homelab_nodeList` -- list all managed nodes and their connection status
  - `homelab_nodeExec` -- execute a command on a specific node by name (requires confirm=true)
  - `homelab_nodeStatus` -- get system status for a specific node (uptime, CPU, memory, disk)
  - `homelab_inventorySync` -- discover nodes from Ansible inventory or Tailscale
- 1 new skill
  - `multi-node-management` -- managing fleets, node inventory, parallel operations, cross-node monitoring
- 1 new rule
  - `inventory-consistency` -- flag nodes in config missing from HOMELAB_NODES registry
- `HOMELAB_NODES` env var for multi-node SSH configuration (JSON object)
- `HOMELAB_ANSIBLE_INVENTORY` env var for Ansible inventory path
- Input validation tests for all 4 new tools

### Changed

- **Infrastructure refactor:** `ssh-api.ts` now supports a node registry via `HOMELAB_NODES` env var
- `execSSH()` accepts an optional `node` parameter to target specific nodes
- All 44 existing tools now accept an optional `node` parameter (defaults to primary Pi)
- New `node-param.ts` utility provides shared zod schema fragment for the node parameter

## [0.8.0] - 2026-04-05

### Added

- 3 new MCP tools for SSL/TLS certificate management
  - `homelab_certCheck` -- check SSL certificate expiry, issuer, and fingerprint for a domain
  - `homelab_certRenew` -- trigger Let's Encrypt certificate renewal via certbot (requires confirm=true)
  - `homelab_certList` -- list all managed certificates from certbot and Nginx Proxy Manager
- 1 new skill
  - `certificate-management` -- Let's Encrypt, self-signed certs, renewal automation, NPM cert integration
- Input validation tests for all 3 new tools

## [0.7.0] - 2026-04-05

### Added

- 4 new MCP tools for OS and package management
  - `homelab_aptUpgradable` -- list upgradable packages with current and candidate versions
  - `homelab_aptHistory` -- show recent apt install, upgrade, and remove history
  - `homelab_kernelInfo` -- kernel version, boot parameters, and loaded modules
  - `homelab_systemdServices` -- list systemd units or get status of a specific unit
- 2 new skills
  - `os-update-management` -- unattended-upgrades config, kernel updates, reboot scheduling
  - `performance-tuning` -- kernel params, swap config, I/O scheduler, GPU memory split
- 1 new rule
  - `resource-limits` -- flag Docker Compose services without memory or CPU limits
- Input validation tests for all 4 new tools

## [0.6.0] - 2026-04-05

### Added

- 4 new MCP tools for log analysis and notifications
  - `homelab_journalLogs` -- query systemd journal with unit, priority, and time filters
  - `homelab_logSearch` -- search across container logs with grep patterns
  - `homelab_ntfySend` -- send a push notification via Ntfy
  - `homelab_ntfyTopics` -- list Ntfy topics and recent messages
- 2 new skills
  - `log-analysis` -- structured log querying, journald workflows, container log searching
  - `notification-workflows` -- Ntfy setup, alert routing, notification pipelines
- `HOMELAB_NTFY_PORT` env var for Ntfy port override (default 8080)
- Input validation tests for all 4 new tools

## [0.5.0] - 2026-04-05

### Added

- 4 new MCP tools for security hardening and auditing
  - `homelab_ufwStatus` -- list UFW firewall rules and status
  - `homelab_fail2banStatus` -- list fail2ban jails, banned IPs, and ban counts
  - `homelab_openPorts` -- scan for listening TCP ports and map to processes
  - `homelab_containerScan` -- scan container images for HIGH/CRITICAL vulnerabilities via Trivy
- 1 new skill
  - `secrets-management` -- managing credentials with Vaultwarden, env vars, Docker secrets, and security auditing
- 2 new rules
  - `privileged-containers` -- flag containers running with elevated privileges or missing security restrictions
  - `weak-credentials` -- flag default/weak passwords and insecure credential storage in compose files
- Input validation tests for all 4 new tools

## [0.4.0] - 2026-04-05

### Added

- 4 new MCP tools for backup and disaster recovery
  - `homelab_backupList` -- list all restic snapshots with optional path, tag, and host filtering
  - `homelab_backupRestore` -- restore files from a snapshot to a target path (requires confirm=true)
  - `homelab_backupDiff` -- show differences between two restic snapshots
  - `homelab_volumeBackup` -- back up a specific Docker volume to restic (requires confirm=true)
- 1 new skill
  - `disaster-recovery` -- full Pi restore workflow, SD card imaging, Docker volume recovery, migration checklist
- 1 new rule
  - `backup-coverage` -- flag Docker services with named volumes not covered by backup jobs
- `HOMELAB_BACKUP_REPO` env var support in all 4 new tools (default `/mnt/backup/restic`)
- Input validation tests for all 4 new tools

## [0.3.0] - 2026-04-05

### Added

- 5 new MCP tools for DNS and reverse proxy management
  - `homelab_adguardStats` -- AdGuard Home DNS statistics and top blocked domains
  - `homelab_adguardFilters` -- list AdGuard filter/blocklists and status
  - `homelab_adguardQueryLog` -- search the AdGuard DNS query log
  - `homelab_npmProxyHosts` -- list Nginx Proxy Manager proxy host configurations
  - `homelab_npmCerts` -- list SSL certificates and expiry dates
- 2 new skills
  - `dns-management` -- AdGuard filters, local DNS records, blocklists
  - `reverse-proxy-management` -- NPM routing, SSL config, access lists
- 1 new rule
  - `exposed-ports` -- flag Compose services with exposed host ports that should use a reverse proxy
- AdGuard authentication via `HOMELAB_ADGUARD_USER`/`HOMELAB_ADGUARD_PASSWORD`
- NPM authentication via `HOMELAB_NPM_EMAIL`/`HOMELAB_NPM_PASSWORD`
- Port overrides: `HOMELAB_ADGUARD_PORT`, `HOMELAB_NPM_PORT`
- Input validation tests for all 5 new tools

## [0.2.1] - 2026-04-05

### Fixed

- `grafanaSnapshot` now supports authentication via `HOMELAB_GRAFANA_TOKEN` (API key) or `HOMELAB_GRAFANA_USER`/`HOMELAB_GRAFANA_PASSWORD` (basic auth)
- All 5 v0.2.0 tools now return human-readable error messages when a service is unreachable (e.g. "Could not connect to Alertmanager on port 9093. Is it running?") instead of raw curl exit codes
- All 5 v0.2.0 tools now support optional port overrides via env vars (`HOMELAB_PROMETHEUS_PORT`, `HOMELAB_GRAFANA_PORT`, `HOMELAB_ALERTMANAGER_PORT`, `HOMELAB_UPTIME_KUMA_PORT`, `HOMELAB_SPEEDTEST_PORT`)
- Updated `.env.example` and `mcp-server/README.md` with new env var documentation

## [0.2.0] - 2026-04-05

### Added

- 5 new MCP tools for monitoring stack integration
  - `homelab_prometheusQuery` -- run PromQL queries against Prometheus
  - `homelab_grafanaSnapshot` -- export Grafana dashboard configs by UID
  - `homelab_uptimeKumaStatus` -- get all Uptime Kuma monitor statuses
  - `homelab_alertList` -- list Alertmanager alerts with optional state filter
  - `homelab_speedtestResults` -- get recent Speedtest Tracker results
- 2 new skills
  - `grafana-dashboards` -- creating, importing, and managing Grafana dashboards
  - `alerting-rules` -- writing Prometheus alerting rules and Alertmanager routing
- Input validation tests for all 5 new tools

## [0.1.0] - 2026-04-05

### Added

- Initial project scaffold
- 10 skills for home lab management
  - pi-system-management, docker-compose-stacks, service-monitoring
  - network-configuration, backup-recovery, ssh-management
  - ansible-workflows, security-hardening, storage-management, troubleshooting
- 5 rules for best-practice enforcement
  - homelab-secrets, compose-arm64, ssh-safety, yaml-conventions, ansible-best-practices
- 15 MCP tools via SSH to Raspberry Pi
  - System: piStatus, piReboot, diskUsage, aptUpdate
  - Containers: serviceHealth, serviceLogs, serviceRestart
  - Compose: composeUp, composeDown, composePull, composePs
  - Network: networkInfo
  - Backup: backupStatus, backupRun
  - SSH: sshTest
- Plugin manifest (.cursor-plugin/plugin.json)
- Python structure tests for skills, rules, and docs
- Vitest input validation tests for MCP tools
- CI/CD workflows (ci.yml, validate.yml)
- Full documentation (README, CLAUDE.md, CONTRIBUTING, ROADMAP, SECURITY)
- Project logo (assets/logo.png)

[0.10.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.10.0
[0.9.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.9.0
[0.8.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.8.0
[0.7.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.7.0
[0.6.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.6.0
[0.5.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.5.0
[0.4.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.4.0
[0.3.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.3.0
[0.2.1]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.2.1
[0.2.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.2.0
[0.1.0]: https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases/tag/v0.1.0
