/**
 * The pretend sim: replays a made-up flight as Nighthaul Link messages, so Nighthaul can be built
 * and tested without MSFS. Packaged for Windows as nighthaul-link-test.exe (the connection test).
 *
 *   npm run pretend -- --from KMEM --to EDDP --speed 20
 *
 * --from, --to  airports from Nighthaul's list (default KMEM to EDDP)
 * --speed       how many times faster than real time (default 20)
 */
import { parseArgs } from "node:util";
import airports from "./airports.json" with { type: "json" };
import { pretendFlight, type Place } from "./profile.ts";
import { LINK_URL } from "./protocol.ts";
import { PortInUseError, startLinkServer } from "./server.ts";

const HELPER = "NIGHTHAUL LINK TEST 0.1.0";
const byIcao = new Map((airports as { icao: string; lat: number; lon: number; elevFt: number }[]).map((a) => [a.icao, a]));

function place(icao: string): Place {
  const a = byIcao.get(icao.toUpperCase());
  if (!a) throw new Error(`${icao} is not in Nighthaul's airport list.`);
  return { lat: a.lat, lon: a.lon, elevFt: a.elevFt };
}

const time = () => new Date().toISOString().slice(11, 19);
const log = (line: string) => console.log(`${time()}  ${line}`);

async function main() {
  const { values } = parseArgs({
    options: { from: { type: "string", default: "KMEM" }, to: { type: "string", default: "EDDP" }, speed: { type: "string", default: "20" } },
  });
  const speed = Math.max(1, Math.min(600, Number(values.speed) || 20));
  const from = values.from.toUpperCase();
  const to = values.to.toUpperCase();
  const flight = pretendFlight({ from: place(from), to: place(to), startTime: Date.now() });

  const server = await startLinkServer({ helper: HELPER, log });
  console.log(`\n  ${HELPER} · pretend sim\n`);
  console.log(`  Listening on ${LINK_URL} (this PC only).`);
  console.log(`  Replaying ${from} to ${to}, ${Math.round(flight.distanceNm)} NM, ${speed}x real time (about ${Math.max(1, Math.ceil(flight.totalSec / speed / 60))} min).`);
  console.log("  In Chrome or Edge on this PC: open Nighthaul, Settings, Sim link, switch it on, and click Allow if the browser asks.");
  console.log("  Close this window or press Ctrl+C to stop.\n");
  server.setSim("PRETEND SIM");

  const started = Date.now();
  let lastPhase = "";
  const tick = () => {
    const t = ((Date.now() - started) / 1000) * speed;
    server.sendSample(flight.at(t));
    const phase = flight.phases.find((p) => t >= p.start && t < p.end)?.name ?? "parked";
    if (phase !== lastPhase) log(`Pretend flight: ${phase}.`);
    lastPhase = phase;
  };
  tick();
  setInterval(tick, 1000);
  process.on("SIGINT", () => void server.close().then(() => process.exit(0)));
}

main().catch((e: unknown) => {
  console.error(`\n  ${e instanceof PortInUseError || e instanceof Error ? e.message : String(e)}\n`);
  // Keep a double-clicked window open long enough to read the message.
  setTimeout(() => process.exit(1), 60_000);
  console.error("  This window closes in a minute (or press Ctrl+C).");
});
