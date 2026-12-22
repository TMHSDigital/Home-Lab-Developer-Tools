/**
 * Runs the real MCP server against the simulated Pi and writes what the tools
 * returned to recordings.json. The questions and the choice of tools are
 * scripted here; no AI model is involved. The results are not edited.
 *
 *   npm run build && node demo/record.mjs           write recordings.json
 *   node demo/record.mjs --as 1.2.3                 the same, for the version about to be released
 *   node demo/record.mjs --check                    fail if they have changed
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { startSimPi } from "./sim-pi/server.mjs";
import { JOBS } from "./jobs.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const NOW = Date.parse("2026-12-01T07:40:00Z");
const out = join(here, "recordings.json");
const as = process.argv.indexOf("--as");
const version = as > 0 ? process.argv[as + 1] : JSON.parse(readFileSync(join(here, "../package.json"), "utf8")).version;

async function runJob(job) {
  // A fresh simulated Pi per job, so one job's fix does not leak into another.
  const pi = await startSimPi({ now: NOW });
  const client = new Client({ name: "homelab-demo", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", pathToFileURL(join(here, "shim.mjs")).href, join(here, "../dist/index.js")],
    // The whole environment: nothing is inherited from the user's settings.
    env: {
      HOMELAB_PI_HOST: "shelf-pi.example",
      HOMELAB_PI_USER: "pi",
      HOMELAB_PI_KEY_PATH: pi.keyPath,
      HOMELAB_PI_HOST_KEY: pi.fingerprint,
      SSH_AUTH_SOCK: "",
      DEMO_NOW: String(NOW),
      DEMO_PORT: String(pi.port),
    },
    stderr: "inherit",
  });
  try {
    await client.connect(transport);
    const steps = [];
    for (const { tool, args = {} } of job.steps) {
      const result = await client.callTool({ name: tool, arguments: args });
      const step = { tool, args, result: result.content.map((c) => c.text).join("\n").trimEnd() };
      if (result.isError) throw new Error(`${job.id}: ${tool} failed: ${step.result}`);
      steps.push(step);
    }
    return { id: job.id, question: job.question, steps, summary: job.summary };
  } finally {
    await client.close();
    await pi.stop();
  }
}

const jobs = await Promise.all(JOBS.map(runJob));
const text = JSON.stringify({ version, simulated: true, clock: new Date(NOW).toISOString(), jobs }, null, 2) + "\n";

if (process.argv.includes("--check")) {
  const strip = (t) => t.replace(/\r\n/g, "\n").replace(/"version": "[^"]+"/, "");
  if (strip(readFileSync(out, "utf8")) !== strip(text)) {
    console.error("demo/recordings.json is out of date: run node demo/record.mjs");
    process.exit(1);
  }
  console.log(`${jobs.length} recordings match.`);
} else {
  writeFileSync(out, text);
  console.log(`Recorded ${jobs.length} jobs, ${jobs.reduce((n, j) => n + j.steps.length, 0)} tool calls.`);
}
