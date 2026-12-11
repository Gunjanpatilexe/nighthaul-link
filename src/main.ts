/**
 * Nighthaul Link: reads MSFS through SimConnect and passes the numbers to Nighthaul in the browser
 * on this PC. Reads only: it defines data requests and never sends anything to the sim.
 * Start it before or after MSFS; it waits for the sim and reconnects when the sim restarts.
 */
import { open, Protocol, SimConnectConstants, SimConnectDataType, SimConnectPeriod, type RecvSimObjectData } from "node-simconnect";
import pkg from "../package.json" with { type: "json" };
import { LINK_URL } from "./protocol.ts";
import { PortInUseError, startLinkServer, type LinkServer } from "./server.ts";
import { NEW_MEMORY, SIMVARS, simName, toSample, type SimValues } from "./sim.ts";

const HELPER = `NIGHTHAUL LINK ${pkg.version}`;
const RETRY_MS = 5_000;
const DEFINITION = 1;
const REQUEST = 1;

const time = () => new Date().toISOString().slice(11, 19);
const log = (line: string) => console.log(`${time()}  ${line}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One session with the sim: resolves when the sim closes or the connection drops. */
async function session(server: LinkServer): Promise<void> {
  const { recvOpen, handle } = await open("Nighthaul Link", Protocol.KittyHawk);
  const name = simName(recvOpen.applicationVersionMajor);
  log(`Connected to ${name}.`);
  server.setSim(name);

  for (const [simvar, unit] of SIMVARS) handle.addToDataDefinition(DEFINITION, simvar, unit, SimConnectDataType.FLOAT64);
  handle.addToDataDefinition(DEFINITION, "TITLE", null, SimConnectDataType.STRING256);
  handle.requestDataOnSimObject(REQUEST, DEFINITION, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.SECOND);

  let memory = NEW_MEMORY;
  handle.on("simObjectData", (recv: RecvSimObjectData) => {
    if (recv.requestID !== REQUEST) return;
    const values = {} as SimValues;
    for (const [simvar] of SIMVARS) values[simvar] = recv.data.readFloat64();
    const title = recv.data.readString256();
    const out = toSample(values, title, memory);
    memory = out.memory;
    if (out.sample) server.sendSample(out.sample);
  });
  handle.on("exception", (e) => log(`The sim reported a problem with a request (exception ${e.exception}).`));

  await new Promise<void>((done) => {
    handle.on("quit", () => done());
    handle.on("close", () => done());
    handle.on("error", (e) => {
      log(`Connection to the sim lost: ${e.message}`);
      done();
    });
  });
  try {
    handle.close();
  } catch {
    // already closed
  }
  server.setSim(null);
  log("The sim closed. Waiting for it to start again.");
}

async function main() {
  const server = await startLinkServer({ helper: HELPER, log });
  console.log(`\n  ${HELPER}\n`);
  console.log(`  Listening on ${LINK_URL} (this PC only). Reads MSFS 2020 or 2024; never changes anything in the sim.`);
  console.log("  In Chrome or Edge on this PC: open Nighthaul, Settings, Sim link, switch it on, and click Allow if the browser asks.");
  console.log("  Leave this window open while you fly. Close it or press Ctrl+C to stop.\n");
  process.on("SIGINT", () => void server.close().then(() => process.exit(0)));

  let waiting = false;
  for (;;) {
    try {
      await session(server);
      waiting = false;
    } catch {
      if (!waiting) log("Waiting for MSFS to start…");
      waiting = true;
    }
    await sleep(RETRY_MS);
  }
}

main().catch((e: unknown) => {
  console.error(`\n  ${e instanceof PortInUseError || e instanceof Error ? e.message : String(e)}\n`);
  console.error("  This window closes in a minute (or press Ctrl+C).");
  setTimeout(() => process.exit(1), 60_000);
});
