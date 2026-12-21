<p align="center">
  <img src="assets/logo.png" alt="Home Lab Developer Tools" width="120">
</p>

<h1 align="center">Home Lab Developer Tools</h1>

<p align="center">
  Home lab and Raspberry Pi workflows for Cursor, Claude Code, and any MCP-compatible editor.
</p>

<p align="center">
  <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/releases"><img src="https://img.shields.io/github/v/release/TMHSDigital/Home-Lab-Developer-Tools?label=version" alt="version"></a>
  <a href="https://www.npmjs.com/package/@tmhs/homelab-mcp"><img src="https://img.shields.io/npm/v/@tmhs/homelab-mcp" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-CC--BY--NC--ND--4.0-green" alt="license"></a>
  <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/"><img src="https://img.shields.io/badge/docs-website-blue" alt="docs"></a>
</p>

<p align="center">
  <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/actions/workflows/validate.yml"><img src="https://img.shields.io/github/actions/workflow/status/TMHSDigital/Home-Lab-Developer-Tools/validate.yml?label=validate" alt="validate"></a>
  <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/actions/workflows/codeql.yml"><img src="https://img.shields.io/github/actions/workflow/status/TMHSDigital/Home-Lab-Developer-Tools/codeql.yml?label=CodeQL" alt="CodeQL"></a>
</p>

<p align="center">
  <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/stargazers"><img src="https://img.shields.io/github/stars/TMHSDigital/Home-Lab-Developer-Tools?style=flat" alt="stars"></a>
  <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/issues"><img src="https://img.shields.io/github/issues/TMHSDigital/Home-Lab-Developer-Tools" alt="issues"></a>
  <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/pulls"><img src="https://img.shields.io/github/issues-pr/TMHSDigital/Home-Lab-Developer-Tools" alt="PRs"></a>
  <a href="https://www.npmjs.com/package/@tmhs/homelab-mcp"><img src="https://img.shields.io/npm/dm/@tmhs/homelab-mcp" alt="downloads"></a>
</p>

<p align="center">
  <strong>22 skills &nbsp;&bull;&nbsp; 11 rules &nbsp;&bull;&nbsp; 62 MCP tools</strong>
</p>

---

## Compatibility

This project works with any AI coding tool that supports skills, rules, or MCP:

| Component | Cursor | Claude Code (terminal) | Claude Code in Cursor | Other MCP clients |
|---|:---:|:---:|:---:|:---:|
| **CLAUDE.md** context | Yes | Yes | Yes | - |
| **22 Skills** (SKILL.md) | Yes | Yes | Yes | - |
| **11 Rules** (.mdc) | Yes | Via CLAUDE.md | Yes | - |
| **62 MCP tools** | Yes | Yes | Yes | Yes |

> **Claude Code** reads `CLAUDE.md` automatically and can reference skills. The MCP server works with any client that supports the MCP stdio transport.

## Quick Start

Install the plugin, then ask anything about your home lab:

```text
"What's the CPU temperature on my Pi?"
"Restart the Grafana container"
"Show me which services are unhealthy"
"Pull latest images and redeploy the monitoring stack"
```

## How It Works

```mermaid
flowchart LR
    A[User asks home lab question] --> B[AI loads a Skill]
    B --> C[Skill guides the response]
    C --> D[MCP tools run commands via SSH]
    D --> E[User gets expert help]
```

---

<details>
<summary><strong>22 Skills</strong> - on-demand home lab expertise</summary>

&nbsp;

| Category | Skill | Description |
|---|---|---|
| **System** | `pi-system-management` | Monitor Pi hardware -- temp, throttling, memory, reboots |
| **Containers** | `docker-compose-stacks` | Manage multi-file Docker Compose deployments |
| **Monitoring** | `service-monitoring` | Prometheus, Grafana, Uptime Kuma, alert rules |
| **Monitoring** | `grafana-dashboards` | Create, import, and manage Grafana dashboards |
| **Monitoring** | `alerting-rules` | Prometheus alerting rules and Alertmanager routing |
| **Network** | `network-configuration` | AdGuard DNS, NPM reverse proxy, Tailscale VPN |
| **Network** | `dns-management` | AdGuard filters, local DNS records, blocklists |
| **Network** | `reverse-proxy-management` | NPM routing, SSL config, access lists |
| **Backup** | `backup-recovery` | Restic backup config, scheduling, and restore |
| **Backup** | `disaster-recovery` | Full Pi restore, SD card imaging, migration checklist |
| **SSH** | `ssh-management` | SSH keys, hardening, tunnels, troubleshooting |
| **Automation** | `ansible-workflows` | Ansible playbooks for multi-node management |
| **Security** | `security-hardening` | UFW, fail2ban, SSH lockdown, container security |
| **Security** | `secrets-management` | Vaultwarden, env vars, Docker secrets, credential auditing |
| **Logs** | `log-analysis` | Structured log querying, journald workflows, container log searching |
| **Notifications** | `notification-workflows` | Ntfy setup, alert routing, notification pipelines |
| **OS** | `os-update-management` | Unattended-upgrades, kernel updates, reboot scheduling |
| **OS** | `performance-tuning` | Kernel params, swap config, I/O scheduler, GPU memory split |
| **Certificates** | `certificate-management` | Let's Encrypt, self-signed certs, renewal automation, NPM cert integration |
| **Multi-Node** | `multi-node-management` | Managing fleets, node inventory, parallel operations, cross-node monitoring |
| **Storage** | `storage-management` | Samba, Syncthing, volumes, disk monitoring |
| **Debug** | `troubleshooting` | Debug crashes, network issues, hardware problems |

</details>

<details>
<summary><strong>11 Rules</strong> - automatic best-practice enforcement</summary>

&nbsp;

| Rule | Scope | What It Does |
|---|---|---|
| `homelab-secrets` | Global (always active) | Flag hardcoded passwords, IPs, and SSH keys |
| `compose-arm64` | Compose files | Flag images without arm64 support, missing healthchecks |
| `ssh-safety` | Global (always active) | Flag dangerous SSH commands (rm -rf, dd, mkfs) |
| `yaml-conventions` | YAML files | Enforce 2-space indent, document start, explicit booleans |
| `ansible-best-practices` | Ansible files | Flag non-FQCN modules, missing tags, shell misuse |
| `exposed-ports` | Compose files | Flag services with exposed host ports that should use a reverse proxy |
| `backup-coverage` | Compose files | Flag Docker volumes not covered by any backup job |
| `privileged-containers` | Compose files | Flag containers with elevated privileges or missing security opts |
| `weak-credentials` | Compose / .env files | Flag default/weak passwords and insecure credential storage |
| `resource-limits` | Compose files | Flag containers without memory or CPU limits |
| `inventory-consistency` | Inventory / .env files | Flag nodes in config missing from HOMELAB_NODES registry |

</details>

---

## Companion: Home Lab MCP Server

The MCP server gives your AI assistant live access to your Raspberry Pi via SSH. Works with Cursor, Claude Code, and any MCP-compatible client.

<p align="center">
  <img src="https://img.shields.io/badge/transport-stdio-blue" alt="transport">
  <img src="https://img.shields.io/badge/tools-62-green" alt="tools">
  <img src="https://img.shields.io/badge/runtime-Node%20%E2%89%A5%2022.12-yellow" alt="runtime">
  <img src="https://img.shields.io/badge/connection-SSH-orange" alt="connection">
</p>

Add to your Cursor MCP config (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "homelab": {
      "command": "node",
      "args": ["./mcp-server/dist/index.js"],
      "cwd": "<path-to>/Home-Lab-Developer-Tools",
      "env": {
        "HOMELAB_PI_HOST": "raspberrypi.local",
        "HOMELAB_PI_USER": "pi",
        "HOMELAB_PI_KEY_PATH": "~/.ssh/id_ed25519"
      }
    }
  }
}
```

<details>
<summary><strong>62 MCP Tools</strong> - full tool reference</summary>

&nbsp;

**System** (4)

| Tool | What It Does |
|---|---|
| `homelab_piStatus` | CPU temp, memory, disk, uptime, clock, voltage, decoded throttle flags |
| `homelab_piReboot` | Safe reboot with pre-checks (requires confirm=true) |
| `homelab_diskUsage` | Disk usage breakdown by directory |
| `homelab_aptUpdate` | Run apt update, list upgradable packages; optional upgrade (requires confirm=true) |

**Containers** (5)

| Tool | What It Does |
|---|---|
| `homelab_serviceHealth` | Docker container health status |
| `homelab_serviceLogs` | Tail container logs |
| `homelab_serviceRestart` | Restart a container (requires confirm=true) |
| `homelab_containerInspect` | Why a container is down or restarting: exit code, OOMKilled, restarts, health log, limits, usage |
| `homelab_dockerPrune` | Reclaim space from dangling or unused images, stopped containers, build cache, networks; never volumes (requires confirm=true) |

**Compose** (5)

| Tool | What It Does |
|---|---|
| `homelab_composeUp` | Start compose stacks or recreate single services (requires confirm=true) |
| `homelab_composeDown` | Stop compose stacks (requires confirm=true) |
| `homelab_composePull` | Pull latest images for stacks or single services and report which images changed |
| `homelab_composePs` | List running compose containers |
| `homelab_composeConfig` | Audit the deployed compose config per service (env values hidden) with rule findings |

**Monitoring** (8)

| Tool | What It Does |
|---|---|
| `homelab_prometheusQuery` | Run a PromQL instant query, or a range query summarized per series (min/max/avg/last) |
| `homelab_grafanaSnapshot` | Export a Grafana dashboard configuration by UID |
| `homelab_grafanaImport` | Import dashboard JSON and return its UID and URL (requires confirm=true) |
| `homelab_uptimeKumaStatus` | Get monitor statuses from an Uptime Kuma status page |
| `homelab_alertList` | List alerts from Alertmanager by state |
| `homelab_alertSilences` | List Alertmanager silences, optionally by state |
| `homelab_alertSilence` | Create a silence for matching alerts or expire one by ID (requires confirm=true) |
| `homelab_speedtestResults` | Get recent Speedtest Tracker results (requires HOMELAB_SPEEDTEST_TOKEN with results:read) |

**DNS / Proxy** (8)

| Tool | What It Does |
|---|---|
| `homelab_adguardStats` | AdGuard Home DNS statistics and top blocked domains |
| `homelab_adguardFilters` | List AdGuard filter/blocklists and status |
| `homelab_adguardQueryLog` | Search the AdGuard DNS query log (one line per query) |
| `homelab_adguardFilterToggle` | Enable or disable an AdGuard filter list by URL (requires confirm=true) |
| `homelab_adguardRewrites` | List local DNS rewrite records |
| `homelab_adguardRewriteSet` | Add or delete a DNS rewrite (requires confirm=true) |
| `homelab_npmProxyHosts` | List NPM proxy host configurations |
| `homelab_npmCerts` | List SSL certificates and expiry dates (EXPIRED/EXPIRING/OK verdict) |

**Network** (1)

| Tool | What It Does |
|---|---|
| `homelab_networkInfo` | IP addresses, DNS, Tailscale status |

**Backup** (8)

| Tool | What It Does |
|---|---|
| `homelab_backupStatus` | Check latest restic snapshots with an OK/STALE age verdict |
| `homelab_backupRun` | Trigger restic backup (requires confirm=true) |
| `homelab_backupList` | List all restic snapshots with path, tag, host filtering |
| `homelab_backupRestore` | Restore files from a snapshot (requires confirm=true) |
| `homelab_backupDiff` | Show differences between two snapshots |
| `homelab_backupCheck` | Verify repository integrity with restic check |
| `homelab_backupForget` | Apply a keep-daily/weekly/monthly retention policy and prune (dry run, or requires confirm=true) |
| `homelab_volumeBackup` | Back up a Docker volume to restic (requires confirm=true) |

**Security** (4)

| Tool | What It Does |
|---|---|
| `homelab_ufwStatus` | List UFW firewall rules and status |
| `homelab_fail2banStatus` | List fail2ban jails, banned IPs, and ban counts |
| `homelab_openPorts` | Scan listening TCP ports and map to processes |
| `homelab_containerScan` | Trivy scan: one image in full, or severity counts for every running image |

**Logs** (2)

| Tool | What It Does |
|---|---|
| `homelab_journalLogs` | Query systemd journal with unit, priority, and time filters |
| `homelab_logSearch` | Search container logs, including stopped ones, with an extended regex |

**Notifications** (2)

| Tool | What It Does |
|---|---|
| `homelab_ntfySend` | Send a push notification via Ntfy |
| `homelab_ntfyTopics` | List Ntfy topics and recent messages |

**Certificates** (3)

| Tool | What It Does |
|---|---|
| `homelab_certCheck` | Check SSL certificate expiry, issuer, and fingerprint (EXPIRED/EXPIRING/OK verdict) |
| `homelab_certRenew` | Trigger Let's Encrypt certificate renewal (requires confirm=true) |
| `homelab_certList` | List all managed certificates from certbot and NPM (EXPIRED/EXPIRING/OK verdict) |

**OS / Packages** (5)

| Tool | What It Does |
|---|---|
| `homelab_aptUpgradable` | List upgradable packages with version details |
| `homelab_aptHistory` | Show dated apt history: install, upgrade, remove, purge, downgrade, reinstall |
| `homelab_kernelInfo` | Kernel version, reboot-required flag, installed kernels, boot parameters, loaded modules |
| `homelab_systemdServices` | List systemd units (all, failed or running), timer schedules, or one unit's status |
| `homelab_systemdControl` | Start, stop, restart, reload, enable or disable a systemd unit (requires confirm=true) |

**Multi-Node** (4)

| Tool | What It Does |
|---|---|
| `homelab_nodeList` | List all managed nodes and connection status |
| `homelab_nodeExec` | Execute a command on a specific node (requires confirm=true) |
| `homelab_nodeStatus` | Get system status for a specific node |
| `homelab_inventorySync` | Discover nodes from Ansible or Tailscale and diff them against HOMELAB_NODES |

**Diagnostics** (2)

| Tool | What It Does |
|---|---|
| `homelab_healthCheck` | Comprehensive self-test (SSH, Docker, curl, restic, certbot, systemd) |
| `homelab_diagnostics` | Collect debug info bundle (OS, kernel, Docker, memory, disk, network) |

**SSH** (1)

| Tool | What It Does |
|---|---|
| `homelab_sshTest` | Test SSH connectivity |

</details>

---

<details>
<summary><strong>Installation</strong></summary>

&nbsp;

### Cursor (plugin + MCP)

Symlink this repo into your Cursor plugins directory:

```powershell
# Windows (PowerShell - run as admin)
New-Item -ItemType SymbolicLink `
  -Path "$env:USERPROFILE\.cursor\plugins\home-lab-developer-tools" `
  -Target "<path-to>\Home-Lab-Developer-Tools"
```

```bash
# macOS / Linux
ln -s /path/to/Home-Lab-Developer-Tools ~/.cursor/plugins/home-lab-developer-tools
```

Build and configure the MCP server:

```bash
cd mcp-server
npm install
npm run build
```

Then add the JSON config from the [MCP Server section](#companion-home-lab-mcp-server) to `.cursor/mcp.json`.

### Claude Code (terminal or in Cursor)

Claude Code reads `CLAUDE.md` automatically when you open this repo. To register the MCP server from the published npm package (no build needed):

```bash
# macOS / Linux
claude mcp add homelab \
  -e HOMELAB_PI_HOST=raspberrypi.local \
  -e HOMELAB_PI_USER=pi \
  -e HOMELAB_PI_KEY_PATH=~/.ssh/id_ed25519 \
  -- npx -y @tmhs/homelab-mcp
```

```powershell
# Windows (PowerShell)
claude mcp add homelab `
  -e HOMELAB_PI_HOST=raspberrypi.local `
  -e HOMELAB_PI_USER=pi `
  -e HOMELAB_PI_KEY_PATH=~/.ssh/id_ed25519 `
  -- npx -y @tmhs/homelab-mcp
```

To run a local build instead, build it and point Claude Code at the absolute path of `dist/index.js`:

```bash
cd mcp-server && npm install && npm run build
claude mcp add homelab \
  -e HOMELAB_PI_HOST=raspberrypi.local \
  -e HOMELAB_PI_USER=pi \
  -e HOMELAB_PI_KEY_PATH=~/.ssh/id_ed25519 \
  -- node "$(pwd)/dist/index.js"
```

`HOMELAB_PI_KEY_PATH` may start with `~`; it is expanded to your home directory. See the [mcp-server configuration reference](mcp-server/README.md#configuration) and [`.env.example`](.env.example) for every setting.

### Other MCP clients

Any client supporting MCP stdio transport can use the Home Lab MCP server. Point it at `node ./mcp-server/dist/index.js` or the global `npx @tmhs/homelab-mcp`.

</details>

<details>
<summary><strong>Example Prompts</strong> - one per skill</summary>

&nbsp;

| Skill | Try This |
|---|---|
| `pi-system-management` | "Is my Pi overheating? Check the CPU temp and throttle status" |
| `docker-compose-stacks` | "Pull latest images and redeploy the monitoring stack" |
| `service-monitoring` | "Set up a Prometheus alert for when disk usage exceeds 85%" |
| `network-configuration` | "Configure AdGuard to block ads for all devices on my network" |
| `backup-recovery` | "When was the last backup? Show me the recent snapshots" |
| `ssh-management` | "Harden my SSH config -- disable password auth, change the port" |
| `ansible-workflows` | "Write an Ansible playbook to deploy all compose stacks" |
| `security-hardening` | "Audit my Pi's firewall rules and suggest improvements" |
| `storage-management` | "Which directories are using the most disk space?" |
| `troubleshooting` | "Grafana won't start -- help me debug the container" |
| `grafana-dashboards` | "Export my main Pi dashboard from Grafana" |
| `alerting-rules` | "Set up an alert for when disk usage goes above 85%" |
| `dns-management` | "Why is example.com being blocked? Check the AdGuard query log" |
| `reverse-proxy-management` | "What services are proxied through NPM? Any certs expiring soon?" |
| `disaster-recovery` | "My Pi died. Walk me through restoring from the latest restic backup" |
| `secrets-management` | "Audit my Pi for weak passwords and scan containers for vulnerabilities" |
| `log-analysis` | "Search all container logs for OOM errors in the last hour" |
| `notification-workflows` | "Send a test notification to my phone via Ntfy" |
| `os-update-management` | "Are there any security updates pending on my Pi?" |
| `performance-tuning` | "My Pi is sluggish with 13 containers. How can I optimize it?" |
| `certificate-management` | "Are any of my SSL certificates expiring soon? Renew them" |
| `multi-node-management` | "List all my nodes and show which ones are online" |

</details>

<details>
<summary><strong>Roadmap</strong></summary>

&nbsp;

| Version | Theme | New Tools | New Skills | New Rules | Cumulative |
|---|---|---|---|---|---|
| v0.1.0 | Foundation | 15 | 10 | 5 | 15 |
| v0.2.0 | Extended Monitoring | +5 | +2 | -- | 20 |
| v0.3.0 | DNS and Reverse Proxy | +5 | +2 | +1 | 25 |
| v0.4.0 | Backup and Recovery | +4 | +1 | +1 | 29 |
| v0.5.0 | Security Hardening | +4 | +1 | +2 | 33 |
| v0.6.0 | Logs and Notifications | +4 | +2 | -- | 37 |
| v0.7.0 | OS and Package Management | +4 | +2 | +1 | 41 |
| v0.8.0 | SSL/TLS Certificates | +3 | +1 | -- | 44 |
| v0.9.0 | Multi-Node Foundation | +4 | +1 | +1 | 48 |
| v0.10.0 | Testing Infrastructure | +2 | -- | -- | 50 |
| v0.11.0 - v0.16.1 | Docs site, command guard, hardening | -- | -- | -- | 50 |
| v0.17.0 | AdGuard filter toggle | +1 | -- | -- | 51 |
| v0.20.0 | Alertmanager silences | +2 | -- | -- | 53 |
| v0.23.0 | Backup verification | +1 | -- | -- | 54 |
| v0.24.0 | systemd unit control | +1 | -- | -- | 55 |
| v0.28.0 | AdGuard DNS rewrites | +2 | -- | -- | 57 |
| v0.29.0 | Grafana dashboard import | +1 | -- | -- | 58 |
| **v0.32.0** | **Container inspect, Docker prune, backup retention, compose config audit** | **+4** | **--** | **--** | **62** |
| v1.0.0 | Stable Release (planned) | -- | -- | -- | -- |

See [ROADMAP.md](ROADMAP.md) for detailed per-version tool, skill, and rule breakdowns.

</details>

---

## Related Projects

- [Docker-Developer-Tools](https://github.com/TMHSDigital/Docker-Developer-Tools) - Docker workflows plugin (same structure)
- [Developer-Tools-Directory](https://github.com/TMHSDigital/Developer-Tools-Directory) - Centralized catalog of all developer tools

## Contributing

Contributions welcome - see [CONTRIBUTING.md](CONTRIBUTING.md). Found a bug? [Open an issue](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/issues).

## License

**CC-BY-NC-ND-4.0** - Copyright 2026 TM Hospitality Strategies. See [LICENSE](LICENSE).

<p align="center">
  <a href="https://github.com/TMHSDigital">Built by TMHSDigital</a>
</p>
