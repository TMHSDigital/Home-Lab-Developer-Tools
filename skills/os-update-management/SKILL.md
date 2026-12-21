---
name: os-update-management
description: Unattended-upgrades config, kernel updates, reboot scheduling
tools:
  - homelab_aptUpdate
  - homelab_aptUpgradable
  - homelab_aptHistory
  - homelab_kernelInfo
  - homelab_systemdServices
standards-version: 1.10.0
---

# OS Update Management

Guide the user through managing operating system updates on their Raspberry Pi, including package updates, kernel upgrades, unattended-upgrades configuration, and scheduled reboot planning.

## Trigger

- User asks about updating their Pi's OS or packages
- User wants to check for available updates without applying them
- User asks about unattended-upgrades or automatic updates
- User mentions "apt upgrade", "kernel update", "reboot schedule", or "package management"
- User wants to review what was recently installed or upgraded
- User asks about update policies or scheduling maintenance windows

## Required Inputs

- SSH connectivity to the Raspberry Pi (validated via `homelab_sshTest`)

Optional:
- Whether to actually apply upgrades (vs just listing)
- Specific packages to investigate
- Desired unattended-upgrades configuration

## Workflow

### Check Current Update Status

1. Run `homelab_aptUpgradable` to see what packages have updates available.
2. If the list is stale, run `homelab_aptUpdate` to refresh the package index first.
3. Review the list -- security updates should be prioritized.

### Review Update History

1. Run `homelab_aptHistory` to see recent package operations. Each line starts with its transaction's `Start-Date`.
2. Look for patterns -- frequent updates to the same package may indicate instability.
3. Compare the newest `Start-Date` with today to judge whether security updates are applied in a timely manner.

### Apply Updates

1. Run `homelab_aptUpgradable` to review pending updates.
2. After the user approves, run `homelab_aptUpdate` with `upgrade: true` and `confirm: true` to apply all pending updates (without `confirm: true` the upgrade is cancelled).
3. Run `homelab_kernelInfo` and read its Reboot Required section (the `/var/run/reboot-required` flag and the packages that set it) and its Installed Kernels section (the running release next to every kernel in `/lib/modules`).
4. If reboot needed, check running services with `homelab_systemdServices` before scheduling.

### Configure Unattended Upgrades

1. Check if unattended-upgrades is installed and running:
   - `homelab_systemdServices` with `unit: "unattended-upgrades.service"`
2. Review the configuration files:
   - `/etc/apt/apt.conf.d/50unattended-upgrades` -- which packages to auto-update
   - `/etc/apt/apt.conf.d/20auto-upgrades` -- update frequency
3. Recommended settings for a home lab Pi:

```
Unattended-Upgrade::Origins-Pattern {
    "origin=Debian,codename=${distro_codename},label=Debian-Security";
    "origin=Raspbian,codename=${distro_codename}";
};
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Mail "root";
```

### Schedule Maintenance Reboots

1. Call `homelab_kernelInfo`. A reboot is pending if Reboot Required says YES, or if Installed Kernels lists a newer version of the running kernel's flavor (for example a newer `-rpi-2712` next to the running one)
3. Use `homelab_systemdServices` with `type: "timer"` to review existing timers
4. Create a systemd timer for scheduled reboots during low-traffic hours

## Key References

- `apt` and `apt-get` man pages
- `unattended-upgrades` documentation
- Raspberry Pi OS release notes for kernel updates
- `/var/log/apt/history.log` for package operation history
- `/var/run/reboot-required` for pending reboot detection

## Example Interaction

**User:** Are there any updates available for my Pi?

**Assistant:**

1. Let me check for upgradable packages.

   *Calls `homelab_aptUpgradable`*

   There are 12 packages with updates available, including 3 security updates for openssl, libssl3, and openssh-server.

2. Let me check when packages were last updated.

   *Calls `homelab_aptHistory` with lines 20*

   The newest entry reads `Start-Date: 2026-12-16  03:12:44 | Upgrade: ...`, so the last update ran 5 days ago. The security updates should be applied soon.

3. Let me check the kernel version too.

   *Calls `homelab_kernelInfo`*

   Reboot Required says no, and Installed Kernels lists only the running 6.12.47+rpt-rpi-2712 for this flavor, so no reboot is pending.

   Recommendations:
   - Apply the 3 security updates soon with `homelab_aptUpdate` (upgrade: true, confirm: true) once you approve
   - The remaining 9 packages can wait for your next maintenance window
   - Consider enabling unattended-upgrades for security patches

## MCP Usage

- `homelab_aptUpgradable` -- check available updates without modifying the system
- `homelab_aptUpdate` -- refresh package index and optionally apply upgrades
- `homelab_aptHistory` -- review dated install, upgrade, remove and purge operations
- `homelab_kernelInfo` -- reboot-required flag and installed kernels next to the running one
- `homelab_systemdServices` -- check unattended-upgrades status or review timers

## Common Pitfalls

- Running `apt upgrade` on a Pi with limited disk can fail mid-upgrade -- check disk space first with `homelab_diskUsage`
- Kernel updates on Raspberry Pi OS require a reboot to take effect
- Unattended-upgrades can restart services unexpectedly -- disable auto-reboot for home lab
- The apt history log rotates -- older entries are in gzipped files
- Running containers may need restarting after library updates (especially libssl)

## See Also

- `pi-system-management` skill for hardware monitoring
- `performance-tuning` skill for kernel parameter optimization
- `docker-compose-stacks` skill for restarting services after updates
- `notification-workflows` skill for alerting on update availability
