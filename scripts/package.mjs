// Packages an entry point as one Windows .exe (a Node single executable application), from any OS.
//
//   node scripts/package.mjs <entry> <name> [--host]
//
// 1. Bundles src/<entry>.ts and its packages into build/<entry>.cjs with esbuild.
// 2. Downloads the official Windows Node of the same version as this Node (checked against
//    nodejs.org's SHA-256 list) into .cache/.
// 3. Builds dist/<name>.exe with `node --build-sea`.
// --host builds for this computer instead (dist/<name>), to try the package here.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const [entry, name, flag] = process.argv.slice(2);
if (!entry || !name) {
  console.error("usage: node scripts/package.mjs <entry> <name> [--host]");
  process.exit(1);
}
const host = flag === "--host";
const root = fileURLToPath(new URL("..", import.meta.url));
for (const d of ["build", "dist", ".cache"]) mkdirSync(root + d, { recursive: true });

const bundle = `${root}build/${entry}.cjs`;
await build({
  entryPoints: [`${root}src/${entry}.ts`],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: `node${process.versions.node.split(".")[0]}`,
  outfile: bundle,
  // ws loads these optional speed-ups only if installed; without them it uses plain JavaScript.
  external: ["bufferutil", "utf-8-validate"],
  legalComments: "none",
  logLevel: "warning",
});

// The official Node build for a platform ("win-x64", or this Mac's "darwin-arm64" for --host):
// SEA needs it, because some builds (Homebrew's, for one) leave out the hook SEA writes into.
async function officialNode(platform) {
  const v = process.version;
  const win = platform.startsWith("win");
  const folder = `node-${v}-${platform}`;
  const dir = `${root}.cache/${folder}`;
  const exe = `${dir}/${win ? "node.exe" : "node"}`;
  if (existsSync(exe)) return exe;
  const archive = `${folder}.${win ? "zip" : "tar.gz"}`;
  const base = `https://nodejs.org/dist/${v}`;
  const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
  const expected = sums.split("\n").find((l) => l.endsWith(`  ${archive}`))?.split(" ")[0];
  if (!expected) throw new Error(`No checksum for ${archive}`);
  const res = await fetch(`${base}/${archive}`);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${base}/${archive}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== expected) throw new Error(`Checksum mismatch for ${archive}`);
  const file = `${root}.cache/${archive}`;
  writeFileSync(file, bytes);
  mkdirSync(dir, { recursive: true });
  if (win) execFileSync("unzip", ["-q", "-o", "-j", file, `${folder}/node.exe`, "-d", dir]);
  else execFileSync("tar", ["-xzf", file, "-C", dir, "--strip-components=2", `${folder}/bin/node`]);
  return exe;
}

const executable = await officialNode(host ? `${process.platform}-${process.arch}` : "win-x64");
const output = `${root}dist/${name}${host ? "" : ".exe"}`;
const config = `${root}build/sea-${name}.json`;
writeFileSync(
  config,
  JSON.stringify({ main: bundle, output, executable, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false }, null, 2),
);
execFileSync(process.execPath, ["--build-sea", config], { stdio: "inherit" });
if (host && process.platform === "darwin") execFileSync("codesign", ["--sign", "-", "--force", output]);
if (!host) removeWindowsSignature(output);

// node.exe arrives signed by the Node.js project; adding the app breaks that signature, and Windows
// treats a broken signature worse than none. Clearing the PE's certificate-table entry leaves a
// plain unsigned program (SmartScreen: "More info", then "Run anyway").
function removeWindowsSignature(file) {
  const b = readFileSync(file);
  const pe = b.readUInt32LE(0x3c);
  if (b.toString("latin1", pe, pe + 4) !== "PE\0\0") throw new Error("not a PE file");
  const opt = pe + 24;
  if (b.readUInt16LE(opt) !== 0x20b) throw new Error("expected a 64-bit PE");
  const certEntry = opt + 112 + 4 * 8; // data directory 4: the certificate table
  b.writeUInt32LE(0, certEntry);
  b.writeUInt32LE(0, certEntry + 4);
  writeFileSync(file, b);
}
const size = (readFileSync(output).length / 1e6).toFixed(1);
console.log(`built ${output} (${size} MB)`);
