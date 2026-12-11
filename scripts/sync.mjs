// Copies the files Nighthaul owns into this project: the message format and the airport list
// (the pretend sim's airports). Run after either changes in nighthaul-ops.
import { copyFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ops = here("../../nighthaul-ops/");
if (!existsSync(ops)) {
  console.error("nighthaul-ops not found beside this folder; nothing copied.");
  process.exit(1);
}
for (const [from, to] of [
  ["src/lib/link/protocol.ts", "../src/protocol.ts"],
  ["src/data/airports.json", "../src/airports.json"],
]) {
  copyFileSync(ops + from, here(to));
  console.log(`copied ${from}`);
}
