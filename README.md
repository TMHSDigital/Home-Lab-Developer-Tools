<p align="center"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/hero-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/hero-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.svg"><img src="assets/readme/hero-light.svg" alt="A small home server taken apart in a row: lid, fan, board, case and backup drive"></picture></p>

<h1 align="center">Home Lab Developer Tools</h1>

<p align="center"><strong>Lets your AI assistant check and repair your home server over SSH.</strong></p>

<p align="center"><a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/">Website</a> &nbsp;|&nbsp; <a href="#install">Install</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools">All 62 tools</a> &nbsp;|&nbsp; <a href="#safety">Safety</a> &nbsp;|&nbsp; <a href="CHANGELOG.md">Changes</a></p>

<p align="center"><a href="https://www.npmjs.com/package/@tmhs/homelab-mcp"><img src="https://img.shields.io/npm/v/@tmhs/homelab-mcp?style=flat-square&label=npm&labelColor=232c66&color=4e5a9e" alt="npm version"></a> <a href="https://github.com/TMHSDigital/Home-Lab-Developer-Tools/actions/workflows/validate.yml"><img src="https://img.shields.io/github/actions/workflow/status/TMHSDigital/Home-Lab-Developer-Tools/validate.yml?branch=main&style=flat-square&label=tests&labelColor=232c66" alt="Test status"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-CC_BY--NC--ND_4.0-4e5a9e?style=flat-square&labelColor=232c66" alt="License: CC BY-NC-ND 4.0"></a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/demo-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/demo-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/demo-dark.svg"><img src="assets/readme/demo-light.svg" alt="A repair in five steps. The recipes site is down. The assistant lists the containers, looks at the failing one, reads its log, previews a restart, then runs it. The container is healthy again."></picture></p>

<p align="center"><sub>Recorded on a simulated Pi. The tool results are real output; the question, the choice of tools and the closing answer were written by hand.</sub></p>

<details>
<summary>The same repair as a still picture and as text</summary>

<p align="center"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/demo-still-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/demo-still-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/demo-still-dark.svg"><img src="assets/readme/demo-still-light.svg" alt="The finished repair, with all five steps shown"></picture></p>

> The recipes site is down. What is wrong, and can you fix it?

1. **List the containers.** `homelab_serviceHealth` returns `recipes Up 6 days (unhealthy)`.
2. **Look at the one that is failing.** `homelab_containerInspect` returns `GET /health: 503 database unavailable`.
3. **Read its log.** `homelab_serviceLogs` returns `giving up on the database; restart recipes to try again`.
4. **Preview the fix.** `homelab_serviceRestart` with `confirm: false` shows `docker restart -- 'recipes'` and runs nothing.
5. **Run it.** `homelab_serviceRestart` with `confirm: true` returns `recipes Up 2 seconds (healthy)`.

> The database had restarted, and the recipes container gave up trying to reconnect. It is healthy again.

The recording is of version 0.33.1, with made-up names. No AI model took part. [Read it in full, with four more](https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#owner).

</details>

<h2 align="center">Which one are you?</h2>

<p align="center"><a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#owner"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/choice-owner-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/choice-owner-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/choice-owner-dark.svg"><img src="assets/readme/choice-owner-light.svg" alt="Chapter 1: I run a home lab and use an AI assistant"></picture></a> <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#developer"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/choice-developer-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/choice-developer-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/choice-developer-dark.svg"><img src="assets/readme/choice-developer-light.svg" alt="Chapter 2: I know Cursor, Claude Code and MCP"></picture></a> <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#new"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/choice-new-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/choice-new-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/choice-new-dark.svg"><img src="assets/readme/choice-new-light.svg" alt="Chapter 3: I am new to home labs"></picture></a></p>

<p align="center"><a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#owner">Questions to try</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#developer">Setup and settings</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#new">First steps</a></p>

<h2 align="center">How it works</h2>

<p align="center"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/how-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/how-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/how-dark.svg"><img src="assets/readme/how-light.svg" alt="Your computer holds the assistant, the MCP server and your SSH key. It connects through your router to your home server over SSH."></picture></p>

The MCP server, a small program that gives your assistant tools, runs on your computer. Your assistant asks it for a tool, and it runs the command on your home server over SSH. Nothing is installed on the home server. It was built for a Raspberry Pi, and most tools work on any Debian or Ubuntu machine.

<h2 align="center">What it can take care of</h2>

<p align="center"><picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/readme/covers-phone-dark.svg"><source media="(max-width: 600px)" srcset="assets/readme/covers-phone-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/readme/covers-dark.svg"><img src="assets/readme/covers-light.svg" alt="Six things on a shelf: containers, backup drives, a monitor, a router, a padlock and a circuit board"></picture></p>

<p align="center"><a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-docker-compose">Containers</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-backups">Backups</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-monitoring">Monitoring</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-adguard-home">Ad blocking</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-tls-reverse-proxy">Certificates</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-raspberry-pi">Raspberry Pi</a><br><a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-system-security">System and security</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-notifications">Notifications</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-inventory-nodes">Several servers</a> &nbsp;|&nbsp; <a href="https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools-connectivity-diagnostics">Diagnostics</a></p>

<a name="quick-start"></a><a name="compatibility"></a><a name="cursor-plugin--mcp"></a><a name="claude-code-terminal-or-in-cursor"></a><a name="other-mcp-clients"></a>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/install-dark.svg"><img src="assets/readme/install-light.svg" alt=""></picture></p>

<h2 align="center">Install</h2>

You need Node.js 22.12 or newer, and an SSH key that already signs in to your server. [No key yet? Start here](https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#new). Read [Safety](#safety) before you connect it.

### First connection

The MCP server signs in only to a machine whose SSH host key this computer already knows. If you have used `ssh` from this computer to the same name before, there is nothing to do. If not, do this once:

1. On the server itself, with its own screen and keyboard, run `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. It prints the machine's fingerprint, which starts with `SHA256:`.
2. On this computer, run `ssh pi@raspberrypi.local`. It shows a fingerprint too. Type `yes` only if the two are the same.

Use the same name here and in `HOMELAB_PI_HOST`: knowing `raspberrypi.local` does not cover the server's number address. Instead of step 2 you can put the fingerprint in `HOMELAB_PI_HOST_KEY`.

### Add it to your assistant

Change the three values to match your server: its address, the user you sign in as, and where your private key is. A key with a passphrase only works through an SSH agent that sets `SSH_AUTH_SOCK`, with `HOMELAB_PI_KEY_PATH` left out. On Windows, a separate key without a passphrase is simpler.

<details open>
<summary><strong>Claude Code</strong></summary>

Run this once in a terminal:

```bash
claude mcp add --scope user homelab -e HOMELAB_PI_HOST=raspberrypi.local -e HOMELAB_PI_USER=pi -e HOMELAB_PI_KEY_PATH=~/.ssh/id_ed25519 -- npx -y @tmhs/homelab-mcp
```

</details>

<details>
<summary><strong>Cursor</strong></summary>

Save this as `.cursor/mcp.json` in your home folder:

```json
{
  "mcpServers": {
    "homelab": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@tmhs/homelab-mcp"],
      "env": {
        "HOMELAB_PI_HOST": "raspberrypi.local",
        "HOMELAB_PI_USER": "pi",
        "HOMELAB_PI_KEY_PATH": "~/.ssh/id_ed25519"
      }
    }
  }
}
```

</details>

<details>
<summary><strong>Another client, or a build from source</strong></summary>

Any client that starts MCP servers over stdio can run `npx -y @tmhs/homelab-mcp` with the same three settings. VS Code reads the Cursor block from `.mcp.json` in the workspace.

To build it yourself:

```bash
git clone https://github.com/TMHSDigital/Home-Lab-Developer-Tools.git
cd Home-Lab-Developer-Tools/mcp-server
npm install
npm run build
```

Then use `node` as the command, with the full path to `mcp-server/dist/index.js` as its argument.

</details>

Then ask your assistant: "Can you reach my Pi?" It should answer with the server's name and how long it has been running. The first start downloads the package and can take a minute; if the assistant gives up waiting, start it again.

Each tool also needs the program it manages on your home server, such as Docker or restic. The backup, firewall and some system tools use `sudo`, so that account needs passwordless `sudo` for those commands. Compose files are expected in `/opt/homelab/docker` and backups in `/mnt/backup/restic`; both can be changed in the [settings](mcp-server/README.md#configuration).

<details>
<summary><strong>If it does not connect</strong></summary>

- **The host key is not known on this computer.** Do the [first connection](#first-connection), with the same name as in `HOMELAB_PI_HOST`. If the assistant runs under another account or in a container, set `HOMELAB_PI_HOST_KEY` or `HOMELAB_KNOWN_HOSTS`.
- **The host key has changed, or does not match.** This is expected after you reinstall the server's system. Otherwise stop: another machine may be answering in its place. If you expected it, read the fingerprint on the server's own screen again. Then run `ssh-keygen -R raspberrypi.local` and `ssh pi@raspberrypi.local`, and compare. If you set `HOMELAB_PI_HOST_KEY`, update that instead.
- **A name or path is refused.** Names and paths are checked before anything is sent. Container names have only letters, digits, `_`, `.` and `-`. `homelab_diskUsage` takes one path, and `homelab_backupRestore` one target; both start with `/` or `~/`. Compose files must be in `HOMELAB_COMPOSE_DIR` or listed in `HOMELAB_COMPOSE_FILES`.
- **The sign-in fails.** Run `ssh pi@raspberrypi.local` in a terminal. If that asks for a password, the server does not have your public key yet.

</details>

<sub>Tested on Windows with version 0.33.0: npx, the npm install, the build from source, and Claude Code. The Cursor and VS Code steps follow those editors' own documentation and have not been tried inside them. Nothing here has been tested on a Mac or Linux yet. [Full setup](https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#setup) covers several servers, the skills and the Cursor plugin.</sub>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/safety-dark.svg"><img src="assets/readme/safety-light.svg" alt=""></picture></p>

<h2 align="center">Safety</h2>

> This server lets an AI assistant run commands on your machine with the rights of the SSH user you choose. Use an account with few rights, keep your client's permission prompts on, and read each request before you approve it: text in logs or web pages can mislead an assistant. The server checks the machine's SSH key and hides the passwords in its own settings, but it cannot recognize every secret in your logs.

[Read the full version](https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#safety). What the tools do:

- Most of the tools only look: status, logs, lists and searches.
- Tools that restart, stop, delete, restore or reconfigure something need `confirm: true`. With `confirm: false` they show which home server and which command, and run nothing. `homelab_aptUpdate` asks only before an upgrade.
- `homelab_composePull` and `homelab_ntfySend` act without that step. One downloads images without starting them; the other sends a notification.
- The assistant sets `confirm` itself, so it does not replace your own approval.
- The MCP server runs on your computer and reads your private key from the path you give it. The key is not copied to your home server or passed to the assistant.
- Whatever a tool returns goes to your AI provider. This project collects nothing.

To report a security problem privately, read [SECURITY.md](SECURITY.md).

<a name="companion-home-lab-mcp-server"></a>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/repository-dark.svg"><img src="assets/readme/repository-light.svg" alt=""></picture></p>

<h2 align="center">What is in this repository</h2>

- **62 MCP tools**, in the npm package. [Search them](https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#tools), or read the [table](mcp-server/README.md#tools) and [every setting](mcp-server/README.md#configuration).
- **[22 skills](skills)** that teach an assistant how to do a job well, such as restoring a backup.
- **[11 rules](rules)** for Cursor that flag common mistakes while you edit Compose files, playbooks and settings.

The skills and rules are not in the npm package. [Setup](https://tmhsdigital.github.io/Home-Lab-Developer-Tools/#skills) shows how to load them.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/contributing-dark.svg"><img src="assets/readme/contributing-light.svg" alt=""></picture></p>

<h2 align="center">Contributing</h2>

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. For a bug, [open an issue](https://github.com/TMHSDigital/Home-Lab-Developer-Tools/issues). [ROADMAP.md](ROADMAP.md) shows what is planned.

<a name="related-projects"></a>[Docker Developer Tools](https://github.com/TMHSDigital/Docker-Developer-Tools) does the same for Docker work, and the [Developer Tools Directory](https://github.com/TMHSDigital/Developer-Tools-Directory) lists the rest.

<h2 align="center">License</h2>

<p align="center"><a href="LICENSE">CC BY-NC-ND 4.0</a>, copyright 2026 TM Hospitality Strategies.<br>Made by <a href="https://github.com/TMHSDigital">TMHSDigital</a>.</p>

<p align="center"><sub>Raspberry Pi is a trademark of Raspberry Pi Ltd, which has no connection with this project and does not endorse it.</sub></p>
