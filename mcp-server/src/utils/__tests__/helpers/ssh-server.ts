import { createHash, generateKeyPairSync } from "node:crypto";
import ssh2 from "ssh2";

export interface HostKey {
  /** Private key for the server. */
  pem: string;
  type: string;
  /** The key as known_hosts and .pub files write it: "ssh-rsa AAAA...". */
  line: string;
  fingerprint: string;
}

/** A fresh host key; nothing here is used outside the test run. */
export function makeHostKey(kind: "rsa" | "ecdsa"): HostKey {
  const { privateKey } = kind === "rsa"
    ? generateKeyPairSync("rsa", { modulusLength: 2048 })
    : generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: kind === "rsa" ? "pkcs1" : "sec1", format: "pem" }).toString();
  const parsed = ssh2.utils.parseKey(pem);
  if (parsed instanceof Error) throw parsed;
  const blob = parsed.getPublicSSH();
  return {
    pem,
    type: parsed.type,
    line: `${parsed.type} ${blob.toString("base64")}`,
    fingerprint: `SHA256:${createHash("sha256").update(blob).digest("base64").replace(/=+$/, "")}`,
  };
}

export interface TestServer {
  port: number;
  /** Commands received; stays empty when the client refuses the server. */
  commands: string[];
  /** Authentication attempts seen. */
  logins: number;
  received: Buffer[];
  close(): Promise<void>;
}

/** An SSH server on 127.0.0.1 that accepts any login and answers every command with "ok". */
export async function startServer(keys: HostKey[]): Promise<TestServer> {
  const clients = new Set<{ end(): unknown }>();
  const server = new ssh2.Server({ hostKeys: keys.map((k) => k.pem) }, (client) => {
    clients.add(client);
    client.on("error", () => undefined);
    client.on("close", () => clients.delete(client));
    client.on("authentication", (ctx) => {
      state.logins++;
      ctx.accept();
    });
    client.on("session", (accept) => {
      accept().on("exec", (acceptExec, _reject, info) => {
        state.commands.push(info.command);
        const stream = acceptExec();
        stream.on("data", (chunk: Buffer) => state.received.push(chunk));
        const reply = () => {
          stream.write("ok\n");
          stream.exit(0);
          stream.end();
        };
        // "input:" commands answer after the client's end of input.
        if (info.command.startsWith("input:")) stream.on("end", reply);
        else reply();
      });
    });
  });
  const state: TestServer = {
    port: 0,
    commands: [],
    logins: 0,
    received: [],
    close: () => new Promise((resolve) => {
      for (const client of clients) client.end();
      server.close(() => resolve());
    }),
  };
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  state.port = (server.address() as { port: number }).port;
  return state;
}
