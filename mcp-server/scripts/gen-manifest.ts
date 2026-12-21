import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest } from "../src/manifest.js";

const out = join(dirname(fileURLToPath(import.meta.url)), "../../mcp-tools.json");
writeFileSync(out, buildManifest());
console.log(`Wrote ${out}`);
