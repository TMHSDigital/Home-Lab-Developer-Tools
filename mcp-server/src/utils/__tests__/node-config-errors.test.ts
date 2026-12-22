import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPrivateKey, listNodes } from "../ssh-api.js";
import { TOOLS } from "../../tool-registry.js";
import { handlerOf } from "../../tools/__tests__/helpers/capture.js";

afterEach(() => vi.unstubAllEnvs());

/** The error a setting causes; it must name the problem without quoting the setting. */
function errorOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return `${(error as Error).message}\n${String((error as Error).cause ?? "")}`;
  }
  throw new Error("expected an error");
}

const PRIVATE = "zq-hiddn-xwvk";

describe("errors about HOMELAB_NODES", () => {
  it.each([
    `{"nas":{"host":"nas","env":{"HOMELAB_NPM_PASSWORD":"${PRIVATE}"`,
    `{"nas":{"host":"nas","env":{"HOMELAB_NPM_PASSWORD":"${PRIVATE}"}},}`,
    `${PRIVATE}`,
    `{"nas": ${PRIVATE}}`,
    `{'nas': '${PRIVATE}'}`,
    `{"a":"${PRIVATE}\n"}`,
    `{"nas":{"host":"nas","env":{"${PRIVATE}":"x"}}}`,
    `{"nas":{"host":"nas","env":{"HOMELAB_NPM_PASSWORD":["${PRIVATE}"]}}}`,
    `{"nas":{"host":"nas","env":"${PRIVATE}"}}`,
    `{"nas":{"host":"nas","port":"${PRIVATE}"}}`,
    `"${PRIVATE}"`,
  ])("do not repeat its contents: %s", async (raw) => {
    vi.stubEnv("HOMELAB_NODES", raw);
    const message = errorOf(() => listNodes());
    expect(message).toContain("HOMELAB_NODES");
    for (let i = 0; i + 4 <= PRIVATE.length; i++) expect(message).not.toContain(PRIVATE.slice(i, i + 4));
    const text = (await handlerOf(TOOLS.nodeList as (server: never) => void)({})).content[0].text;
    expect(text).not.toContain(PRIVATE.slice(0, 4));
  });

  it("say where a syntax error is", () => {
    vi.stubEnv("HOMELAB_NODES", '{\n  "nas": {"host": "nas"},\n  "pi": oops\n}');
    expect(errorOf(() => listNodes())).toMatch(/HOMELAB_NODES is not valid JSON \(line 3, column 9\)/);
    vi.stubEnv("HOMELAB_NODES", '{"nas":{"host":"nas"}');
    expect(errorOf(() => listNodes())).toMatch(/HOMELAB_NODES is not valid JSON \(it ends too early/);
  });
});

describe("errors about the private key setting", () => {
  it.each([
    `-----BEGIN OPENSSH PRIVATE KEY-----\n${PRIVATE}\n-----END OPENSSH PRIVATE KEY-----`,
    `-----BEGIN OPENSSH PRIVATE KEY----- ${PRIVATE} -----END OPENSSH PRIVATE KEY-----`,
    `${PRIVATE}\nmore`,
    `b3BlbnNzaC1rZXktdjEAAAA${"Ab1+/".repeat(60)}`,
  ])("do not repeat a key pasted instead of its path", (value) => {
    const message = errorOf(() => loadPrivateKey(value));
    expect(message).toContain("HOMELAB_PI_KEY_PATH");
    expect(message).toMatch(/path to the key file/);
    expect(message).not.toContain(PRIVATE);
    expect(message).not.toContain("b3BlbnNz");
  });

  it("still name a path that cannot be read", () => {
    expect(errorOf(() => loadPrivateKey("/nonexistent/my key"))).toContain("my key");
  });
});
