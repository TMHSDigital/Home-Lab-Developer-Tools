# Roadmap

## Version Summary

| Version | Theme | New Tools | New Skills | New Rules | Cumulative Tools |
|---------|-------|-----------|------------|-----------|-----------------|
| **v0.1.0** | Foundation | 15 | 10 | 5 | 15 |
| v0.2.0 | Extended Monitoring | +5 | +2 | -- | 20 |
| v0.3.0 | DNS and Reverse Proxy | +5 | +2 | +1 | 25 |
| v0.4.0 | Backup and Recovery | +4 | +1 | +1 | 29 |
| v0.5.0 | Security Hardening | +4 | +1 | +2 | 33 |
| v0.6.0 | Logs and Notifications | +4 | +2 | -- | 37 |
| v0.7.0 | OS and Package Management | +4 | +2 | +1 | 41 |
| v0.8.0 | SSL/TLS Certificates | +3 | +1 | -- | 44 |
| v0.9.0 | Multi-Node Foundation | +4 | +1 | +1 | 48 |
| v0.10.0 | Testing Infrastructure | +2 | -- | -- | 50 |
| v0.11.0 - v0.13.3 | Documentation Site and maintenance | -- | -- | -- | 50 |
| v0.14.0 | Command Guard and Confirm Gates | -- | -- | -- | 50 |
| v0.15.0 - v0.16.1 | Hardening and docs | -- | -- | -- | 50 |
| v0.17.0 | AdGuard filter toggle | +1 | -- | -- | 51 |
| v0.20.0 | Alertmanager silences | +2 | -- | -- | 53 |
| v0.23.0 | Backup verification | +1 | -- | -- | 54 |
| v0.24.0 | systemd unit control | +1 | -- | -- | 55 |
| v0.28.0 | AdGuard DNS rewrites | +2 | -- | -- | 57 |
| v0.29.0 | Grafana dashboard import | +1 | -- | -- | 58 |
| v0.32.0 | Container inspect, Docker prune, backup retention, compose config audit | +4 | -- | -- | 62 |
| v1.0.0 | Stable Release (planned) | -- | -- | -- | -- |

---

## v0.1.0 - Foundation

- [x] 10 skills covering core home lab workflows
- [x] 5 rules for best-practice enforcement
- [x] 15 MCP tools for Pi management via SSH
- [x] Plugin manifest and structure tests
- [x] CI/CD pipelines (validate, typecheck, CodeQL, release drafter, npm publish)
- [x] npm package published (`@tmhs/homelab-mcp`)

---

## v0.2.0 - Extended Monitoring

Deep integration with the monitoring stack already running on the Pi.

**MCP tools (+5):**

- [x] `homelab_prometheusQuery` -- run PromQL queries against Prometheus
- [x] `homelab_grafanaSnapshot` -- export Grafana dashboard snapshots
- [x] `homelab_uptimeKumaStatus` -- get Uptime Kuma monitor statuses
- [x] `homelab_alertList` -- list active Alertmanager alerts
- [x] `homelab_speedtestResults` -- get recent Speedtest Tracker results

**Skills (+2):**

- [x] `grafana-dashboards` -- creating and managing dashboards
- [x] `alerting-rules` -- writing Prometheus alert rules

---

## v0.3.0 - DNS and Reverse Proxy

Manage the network gateway layer -- AdGuard Home and Nginx Proxy Manager.

**MCP tools (+5):**

- [x] `homelab_adguardStats` -- query/filter stats, top blocked domains
- [x] `homelab_adguardFilters` -- list/toggle filter lists
- [x] `homelab_adguardQueryLog` -- search DNS query log
- [x] `homelab_npmProxyHosts` -- list proxy host configs from NPM
- [x] `homelab_npmCerts` -- list SSL certificates and expiry dates

**Skills (+2):**

- [x] `dns-management` -- AdGuard filters, local DNS records, blocklists
- [x] `reverse-proxy-management` -- NPM routing, SSL config, access lists

**Rules (+1):**

- [x] `exposed-ports` -- flag services bound to 0.0.0.0 or missing proxy config

---

## v0.4.0 - Backup and Recovery

Go beyond "check status / trigger backup" to full disaster recovery workflows.

**MCP tools (+4):**

- [x] `homelab_backupList` -- list all restic snapshots with filtering
- [x] `homelab_backupRestore` -- restore files from a snapshot (requires confirm=true)
- [x] `homelab_backupDiff` -- diff two snapshots
- [x] `homelab_volumeBackup` -- backup a specific Docker volume

**Skills (+1):**

- [x] `disaster-recovery` -- full Pi restore workflow, SD card imaging, migration checklist

**Rules (+1):**

- [x] `backup-coverage` -- flag Docker volumes not covered by any backup job

---

## v0.5.0 - Security Hardening

Deeper security tooling and automated auditing.

**MCP tools (+4):**

- [x] `homelab_ufwStatus` -- list UFW rules and status
- [x] `homelab_fail2banStatus` -- list jails, banned IPs, recent bans
- [x] `homelab_openPorts` -- scan for listening ports and map to services
- [x] `homelab_containerScan` -- check running containers for known vulnerabilities (via Trivy or similar)

**Skills (+1):**

- [x] `secrets-management` -- managing credentials with Vaultwarden, env vars, Docker secrets

**Rules (+2):**

- [x] `privileged-containers` -- flag containers running as root or with privileged mode
- [x] `weak-credentials` -- flag default/weak passwords in compose env vars

---

## v0.6.0 - Logs and Notifications

Centralized log access and alerting pipelines.

**MCP tools (+4):**

- [x] `homelab_journalLogs` -- query systemd journal with filters (unit, priority, time range)
- [x] `homelab_logSearch` -- search across container logs with grep patterns
- [x] `homelab_ntfySend` -- send a notification via Ntfy
- [x] `homelab_ntfyTopics` -- list Ntfy topics and recent messages

**Skills (+2):**

- [x] `log-analysis` -- structured log querying, journald workflows, container log searching
- [x] `notification-workflows` -- Ntfy setup, alert routing, notification pipelines

---

## v0.7.0 - OS and Package Management

System-level maintenance beyond apt update.

**MCP tools (+4):**

- [x] `homelab_aptUpgradable` -- list upgradable packages with version details
- [x] `homelab_aptHistory` -- show recent apt install/upgrade history
- [x] `homelab_kernelInfo` -- kernel version, loaded modules, boot params
- [x] `homelab_systemdServices` -- list systemd units or show one unit's status (read-only)
- [x] `homelab_systemdControl` -- start/stop/restart/reload/enable/disable a unit (confirm-gated, added later)

**Skills (+2):**

- [x] `os-update-management` -- unattended-upgrades config, kernel updates, reboot scheduling
- [x] `performance-tuning` -- kernel params, swap config, I/O scheduler, GPU memory split

**Rules (+1):**

- [x] `resource-limits` -- flag containers without memory/CPU limits set

---

## v0.8.0 - SSL/TLS Certificates

Certificate lifecycle management.

**MCP tools (+3):**

- [x] `homelab_certCheck` -- check SSL cert expiry for a domain/host
- [x] `homelab_certRenew` -- trigger Let's Encrypt renewal (requires confirm=true)
- [x] `homelab_certList` -- list all managed certificates and their status

**Skills (+1):**

- [x] `certificate-management` -- Let's Encrypt, self-signed certs, renewal automation, NPM cert integration

---

## v0.9.0 - Multi-Node Foundation

Support managing multiple SSH targets. Core infrastructure change.

**MCP tools (+4):**

- [x] `homelab_nodeList` -- list all managed nodes and their connection status
- [x] `homelab_nodeExec` -- execute a command on a specific node by name
- [x] `homelab_nodeStatus` -- get system status for a specific node (like piStatus but for any node)
- [x] `homelab_inventorySync` -- sync/discover nodes from Ansible inventory or Tailscale

**Infrastructure changes:**

- [x] `ssh-api.ts` refactored to support a node registry (env var or config file for multiple hosts)
- [x] All existing tools gain optional `node` parameter (defaults to primary Pi)

**Skills (+1):**

- [x] `multi-node-management` -- managing fleets, inventory, parallel operations

**Rules (+1):**

- [x] `inventory-consistency` -- flag nodes in inventory but unreachable, or missing from inventory

---

## v0.10.0 - Testing Infrastructure

Real test coverage before v1.0.

**MCP tools (+2):**

- [x] `homelab_healthCheck` -- comprehensive self-test (SSH connectivity, Docker availability, required tools present)
- [x] `homelab_diagnostics` -- collect debug info bundle (versions, connectivity, config)

**Testing layers:**

- [x] Integration tests with mocked SSH (vi.mock execSSH)
- [x] E2E test suite that runs against a real Pi (gated behind `HOMELAB_TEST_PI=true` env var)
- [x] CI workflow for manual/scheduled E2E runs (.github/workflows/e2e.yml)

---

## v0.11.0 - v0.13.3 - Documentation Site and maintenance

- [x] GitHub Pages site generated from `site.json`, `mcp-tools.json`, skills and rules by the shared site template (v0.11.0, v0.12.0)
- [x] Dark/light mode and collapsible skill, rule and install sections on the site (v0.11.0)
- [x] `publish.yml` moved to npm trusted publishing (OIDC, no `NPM_TOKEN`) (v0.12.0)
- [x] `standards-version` frontmatter on skills and rules (v0.12.1)
- [x] Dependency updates (v0.13.x)

Not done from the original plan (still open): an interactive tool reference with per-parameter examples and output samples, skill and rule catalogs with example prompts and violations, and site search.

---

## v0.14.0 - Command Guard and Confirm Gates

- [x] Runtime command safety guard in `execSSH` blocking catastrophic patterns
- [x] `HOMELAB_DRY_RUN` env var for testing without SSH connections
- [x] Confirm gate extended to `homelab_serviceRestart`, `homelab_composeUp`, `homelab_composeDown`
- [x] Shared `confirmParam`/`confirmCancelled` helpers used by all gated tools
- [x] Personal SSH defaults replaced with generic `raspberrypi.local` / `pi` placeholders
- [x] `UnsafeCommandError` error class for guard rejections
- [x] Unit tests for command guard and dry-run mode

---

## v0.15.0 - v0.29.x - Hardening and new tools

See [CHANGELOG.md](CHANGELOG.md) for the full list. Highlights:

- [x] `homelab_adguardFilterToggle` -- enable or disable an AdGuard filter list (confirm-gated, v0.17.0)
- [x] `homelab_alertSilences` / `homelab_alertSilence` -- list, create and expire Alertmanager silences (v0.20.0)
- [x] MCP tool annotations, confirm previews, configurable SSH port, `node: "all"` fan-out, MCP prompts and resources
- [x] `homelab_backupCheck` and the OK/STALE verdict in `homelab_backupStatus` (v0.23.0)
- [x] `homelab_systemdControl` -- confirm-gated systemd unit control (v0.24.0)
- [x] `homelab_adguardRewrites` / `homelab_adguardRewriteSet` -- list, add and delete local DNS rewrites (confirm-gated, v0.28.0)
- [x] `homelab_grafanaImport` -- confirm-gated Grafana dashboard import (v0.29.0)
- [x] Releases automated by `release.yml` (version bump, tag, GitHub release, npm publish)

---

## Planned

- [ ] `homelab_configValidate` -- validate environment setup and probe every configured service (#154)
- [ ] `homelab_configExport` -- export the resolved MCP server config with secrets masked
- [ ] Quality pass: tools (error handling, timeouts, output), skills (accuracy, cross-links), rules (false positives)

---

## v1.0.0 - Stable Release

Production-ready, fully tested, fully documented.

**Release criteria:**

- [ ] All tools tested against live Pi environments (e2e CI green)
- [ ] npm package published with provenance (`@tmhs/homelab-mcp`)
- [ ] GitHub Pages site live with full tool/skill/rule reference
- [ ] Multi-node support functional
- [ ] No known bugs in issue tracker
- [ ] CHANGELOG, README, CLAUDE.md, ROADMAP.md, plugin.json all version-synced

**Current counts (v0.32): 62 MCP tools, 22 skills, 11 rules**

---

## Completed

- v0.10.0: Testing Infrastructure -- 2 new tools (healthCheck, diagnostics), integration tests with mocked SSH, E2E test suite gated behind HOMELAB_TEST_PI, CI workflow for e2e
- v0.9.0: Multi-Node Foundation -- 4 new tools (nodeList, nodeExec, nodeStatus, inventorySync), ssh-api.ts refactored for multi-node, all 44 existing tools gain optional node parameter, 1 new skill (multi-node-management), 1 new rule (inventory-consistency)
- v0.8.0: SSL/TLS Certificates -- 3 new tools (certCheck, certRenew, certList), 1 new skill (certificate-management)
- v0.7.0: OS and Package Management -- 4 new tools (aptUpgradable, aptHistory, kernelInfo, systemdServices), 2 new skills (os-update-management, performance-tuning), 1 new rule (resource-limits)
- v0.6.0: Logs and Notifications -- 4 new tools (journalLogs, logSearch, ntfySend, ntfyTopics), 2 new skills (log-analysis, notification-workflows)
- v0.5.0: Security Hardening -- 4 new tools (ufwStatus, fail2banStatus, openPorts, containerScan), 1 new skill (secrets-management), 2 new rules (privileged-containers, weak-credentials)
- v0.4.0: Backup and Recovery -- 4 new tools (backupList, backupRestore, backupDiff, volumeBackup), 1 new skill (disaster-recovery), 1 new rule (backup-coverage)
- v0.3.0: DNS and Reverse Proxy -- 5 new tools (adguardStats, adguardFilters, adguardQueryLog, npmProxyHosts, npmCerts), 2 new skills (dns-management, reverse-proxy-management), 1 new rule (exposed-ports)
- v0.2.0: Extended Monitoring -- 5 new tools (prometheusQuery, grafanaSnapshot, uptimeKumaStatus, alertList, speedtestResults), 2 new skills (grafana-dashboards, alerting-rules)
- v0.1.0: Foundation release with 15 tools, 10 skills, 5 rules
