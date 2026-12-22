import { describe, it, expect, vi } from "vitest";

vi.mock("../../utils/ssh-api.js", async (importOriginal) => {
  const { mockSSHModule } = await import("./helpers/mock-ssh.js");
  return mockSSHModule(await importOriginal<typeof import("../../utils/ssh-api.js")>());
});
import { useSSHMock } from "./helpers/mock-ssh.js";
import { execSSH } from "../../utils/ssh-api.js";
import { handlerOf } from "./helpers/capture.js";
import { register as ntfySend } from "../ntfySend.js";
import { register as grafanaSnapshot } from "../grafanaSnapshot.js";

const mockExecSSH = vi.mocked(execSSH);
useSSHMock(mockExecSSH);

describe("ntfySend message", () => {
  it.each(["@/etc/hostname", "@-", "Backup done", "line 1\nline 2", "Größe: 5 °C 写真 'ok' \"yes\""])(
    "sends %j as the literal message body",
    async (message) => {
      mockExecSSH.mockResolvedValueOnce("");
      await handlerOf(ntfySend)({ topic: "alerts", message });
      const [command, , options] = mockExecSSH.mock.calls[0];
      // curl reads a data argument that starts with @ as a file name, so the text travels as input.
      expect(String(command)).toBe("curl -sf --data-binary @-  'http://localhost:8080/alerts'");
      expect((options as { stdin?: string }).stdin).toBe(message);
    },
  );

  it.each([{ title: "a\nEmail: x" }, { title: "a\r\nAttach: x" }, { tags: "a\nActions: x" }])(
    "accepts only one line in %j",
    async (extra) => {
      await expect(async () => handlerOf(ntfySend)({ topic: "alerts", message: "m", ...extra })).rejects.toThrow();
      expect(mockExecSSH).not.toHaveBeenCalled();
    },
  );

  it("keeps quotes and other languages in the title", async () => {
    mockExecSSH.mockResolvedValueOnce("");
    await handlerOf(ntfySend)({ topic: "alerts", message: "m", title: "Oma's Küche 写真" });
    expect(String(mockExecSSH.mock.calls[0][0])).toContain("-H 'Title: Oma'\\''s Küche 写真'");
  });
});

describe("grafanaSnapshot UID", () => {
  it.each(["../../admin/settings", "a/b", "a?x=1", "a#b", "..", "%2e%2e", "a b", "", "x".repeat(41)])(
    "refuses %j",
    async (dashboard) => {
      await expect(async () => handlerOf(grafanaSnapshot)({ dashboard })).rejects.toThrow();
      expect(mockExecSSH).not.toHaveBeenCalled();
    },
  );

  it("accepts Grafana's own UID forms", async () => {
    for (const dashboard of ["rYdddlPWk", "node-exporter_full", "a".repeat(40)]) {
      mockExecSSH.mockResolvedValueOnce("{}");
      await handlerOf(grafanaSnapshot)({ dashboard });
    }
    expect(mockExecSSH).toHaveBeenCalledTimes(3);
  });
});
