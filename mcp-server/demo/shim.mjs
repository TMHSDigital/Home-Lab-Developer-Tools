/**
 * Preloaded into the MCP server while recording. It stops the clock at the
 * simulated Pi's time, and sends shelf-pi.example to the simulated Pi on this
 * computer. A connection to anything else is refused, so a recording can
 * never reach a real machine.
 */
import net from "node:net";

const now = Number(process.env.DEMO_NOW);
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) { a.length ? super(...a) : super(now); }
  static now() { return now; }
};

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (opts?.host !== "shelf-pi.example") throw new Error(`Demo refused a connection to ${opts?.host}`);
  return connect.call(this, { host: "127.0.0.1", port: Number(process.env.DEMO_PORT) });
};
