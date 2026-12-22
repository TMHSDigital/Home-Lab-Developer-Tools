import { describe, it, expect, vi, afterEach } from "vitest";
import { userCommandLine } from "../shell.js";
import { execSSH } from "../ssh-api.js";
import { makeHostKey, startServer } from "./helpers/ssh-server.js";

const hostKey = makeHostKey("rsa");

afterEach(() => { vi.unstubAllEnvs(); });

describe("SSH stdin transport", () => {
  it.each(["empty", "large"])("sends %s input and EOF over a real local SSH channel", async (size) => {
    const input = size === "empty" ? "" : "台北's dashboard\n".repeat(70000);
    const server = await startServer([hostKey]);
    try {
      vi.stubEnv("HOMELAB_NODES", "");
      vi.stubEnv("HOMELAB_DRY_RUN", "");
      vi.stubEnv("HOMELAB_PI_HOST", "127.0.0.1");
      vi.stubEnv("HOMELAB_PI_PORT", String(server.port));
      vi.stubEnv("HOMELAB_PI_HOST_KEY", hostKey.fingerprint);
      vi.stubEnv("HOMELAB_PI_KEY_PATH", "");
      vi.stubEnv("SSH_AUTH_SOCK", "");
      // The server answers only after the end of the input.
      await expect(execSSH(userCommandLine("input: receive").withInput(input, "test data"), undefined, { timeoutMs: 5000 })).resolves.toBe("ok");
      expect(Buffer.concat(server.received).toString("utf8")).toBe(input);
    } finally {
      await server.close();
    }
  }, 10000);
});
