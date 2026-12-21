---
name: ssh-management
description: Manage SSH keys, harden SSH configuration, set up tunnels, and troubleshoot connection issues.
tools:
  - homelab_sshTest
  - homelab_journalLogs
  - homelab_systemdServices
  - homelab_nodeExec
  - homelab_ufwStatus
  - homelab_networkInfo
standards-version: 1.10.0
---

# SSH Management

## Trigger

Use this skill when the user wants to:
- Generate or rotate SSH keys for Pi access
- Harden sshd_config on the Raspberry Pi
- Set up SSH tunnels or port forwarding to home lab services
- Debug SSH connection failures or timeouts
- Configure SSH agent forwarding from Windows to the Pi
- Manage authorized_keys entries for multiple users or machines

## Required Inputs

- Target Pi hostname or IP (from `.env` or user-provided)
- SSH username (typically the non-root user configured during provisioning)
- For tunnel setup: local port, remote host, and remote port
- For key rotation: desired key type (ed25519 recommended) and passphrase preference

## Workflow

1. **Verify connectivity** -- call `homelab_sshTest` to confirm the Pi is reachable before making changes.
2. **Assess current config** -- call `homelab_piStatus` to check uptime, then inspect sshd via `homelab_systemdServices` with `unit: "ssh.service"` and its journal via `homelab_journalLogs` with `unit: "ssh"`.
3. **Key generation** (if requested):
   - Generate an ed25519 key pair on the Windows host using `ssh-keygen -t ed25519 -C "homelab-<hostname>"`.
   - Copy the public key to the Pi's `~/.ssh/authorized_keys` using `ssh-copy-id` or manual append.
   - Verify key-based login works before disabling password auth.
4. **Harden sshd_config** (if requested):
   - Disable password authentication: `PasswordAuthentication no`
   - Disable root login: `PermitRootLogin no`
   - Restrict to key-only: `PubkeyAuthentication yes`
   - Set `MaxAuthTries 3` and `LoginGraceTime 30`
   - Limit allowed users: `AllowUsers <username>`
   - Apply the change via `homelab_nodeExec` with `node: "default"` (or the target node), `command: "sudo sshd -t && sudo systemctl reload ssh"` and `confirm: true` (validates the config first; `reload` keeps existing sessions open; the unit is `ssh` on Debian/Raspberry Pi OS). Keep the current session open until `homelab_sshTest` succeeds.
5. **Tunnel setup** (if requested):
   - Local forward: `ssh -L <localPort>:<remoteHost>:<remotePort> user@pi`
   - Remote forward: `ssh -R <remotePort>:localhost:<localPort> user@pi`
   - Dynamic SOCKS proxy: `ssh -D <port> user@pi`
   - For persistent tunnels, configure entries in `~/.ssh/config` with `ServerAliveInterval 60`.
6. **Agent forwarding**:
   - Enable `ForwardAgent yes` in the SSH config block for the Pi host.
   - Ensure `ssh-agent` is running on Windows (via OpenSSH Authentication Agent service).
   - Add the key with `ssh-add`.
7. **Validate** -- call `homelab_sshTest` again after changes to confirm nothing broke.

## Key References

- OpenSSH sshd_config man page: key directives for hardening
- SSH config file (`~/.ssh/config`) syntax for host aliases and tunnel definitions
- Windows OpenSSH client documentation for agent and key management
- Ansible `ansible.builtin.authorized_key` module for automating key deployment

## Example Interaction

**User**: "Harden SSH on my Pi -- disable password auth and set up an SSH config entry."

**Agent response**:

1. Call `homelab_sshTest` to verify the Pi is reachable.
2. Generate an ed25519 key if the user does not have one:
   ```powershell
   ssh-keygen -t ed25519 -C "homelab-pi5" -f "$HOME\.ssh\id_ed25519_homelab"
   ```
3. Copy the public key to the Pi's authorized_keys.
4. Update sshd_config on the Pi to disable password auth, disable root login, and restrict to the user's account.
5. Reload sshd via `homelab_nodeExec` with `node: "default"` (or the target node), `command: "sudo sshd -t && sudo systemctl reload ssh"` and `confirm: true` (validates the config first; `reload` keeps existing sessions open; the unit is `ssh` on Debian/Raspberry Pi OS).
6. Call `homelab_sshTest` to confirm key-based access works.
7. Create an SSH config entry on Windows:
   ```
   Host pi5
       HostName 192.168.1.100
       User matt
       IdentityFile ~/.ssh/id_ed25519_homelab
       ServerAliveInterval 60
       ServerAliveCountMax 3
   ```

## MCP Usage

| Tool | Purpose |
|------|---------|
| `homelab_sshTest` | Verify SSH connectivity before and after config changes |
| `homelab_piStatus` | Check Pi uptime and basic system state |
| `homelab_nodeExec` | Validate and reload sshd after config changes (`confirm: true`) |
| `homelab_systemdServices` | Check the `ssh.service` unit status |
| `homelab_journalLogs` | Inspect sshd journal entries (`unit: "ssh"`) for auth failures or config errors |
| `homelab_networkInfo` | Verify the Pi's IPv4 addresses and default route |
| `homelab_ufwStatus` | Check UFW allows the SSH port before changing it |

## Common Pitfalls

- **Locking yourself out** -- always verify key-based login works in a separate session before disabling password auth. Keep a backup access method (e.g., console via Cockpit or physical access).
- **Wrong permissions** -- `~/.ssh` must be 700, `authorized_keys` must be 600. sshd silently ignores keys with wrong permissions.
- **Agent forwarding security** -- only enable ForwardAgent for trusted hosts. A compromised Pi with agent forwarding can use your keys.
- **Firewall blocking** -- if UFW is active, ensure port 22 (or custom SSH port) is allowed before restarting sshd. Call `homelab_ufwStatus` to check. After moving sshd to another port, set `HOMELAB_PI_PORT` (or `port` in the node's `HOMELAB_NODES` entry) so the MCP tools can still connect.
- **Windows line endings** -- if editing sshd_config or authorized_keys from Windows, ensure LF line endings, not CRLF.

## See Also

- `security-hardening` -- broader hardening including fail2ban and UFW integration with SSH
- `ansible-workflows` -- automate SSH key deployment across multiple nodes
- `troubleshooting` -- debug SSH connection failures and timeout issues
