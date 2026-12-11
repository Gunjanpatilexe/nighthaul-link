import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { WebSocket } from "ws";
import { parseLinkMessage, type LinkMessage, type SampleMessage } from "../src/protocol.ts";
import { isAllowedOrigin, startLinkServer } from "../src/server.ts";

test("only Nighthaul's own pages may connect", () => {
  for (const ok of ["https://gunjanpatil.com", "https://www.gunjanpatil.com", "http://localhost:5173", "http://127.0.0.1:4620", "http://localhost"])
    assert.equal(isAllowedOrigin(ok), true, ok);
  for (const no of [undefined, "", "null", "http://gunjanpatil.com", "https://gunjanpatil.com.evil.example", "https://evil.example", "http://localhost.evil.example", "file://"])
    assert.equal(isAllowedOrigin(no), false, String(no));
});

test("the protocol file matches Nighthaul's original", (t) => {
  let original: string;
  try {
    original = readFileSync(new URL("../../nighthaul-ops/src/lib/link/protocol.ts", import.meta.url), "utf8");
  } catch {
    t.skip("nighthaul-ops is not beside this folder");
    return;
  }
  assert.equal(readFileSync(new URL("../src/protocol.ts", import.meta.url), "utf8"), original, "run npm run sync");
});

const sample: SampleMessage = {
  type: "sample", lat: 35, lon: -90, altFt: 300, gsKt: 0, hdgTrue: 0, vsFpm: 0, fuelKg: 50_000,
  onGround: true, parkingBrake: true, enginesRunning: 0, title: "TEST", simTime: 0, touchdownFpm: null,
};

function open(port: number, origin?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, origin ? { origin } : {});
  const got: LinkMessage[] = [];
  ws.on("message", (d) => {
    const m = parseLinkMessage(String(d));
    if (m) got.push(m);
  });
  return { ws, got };
}
const until = async (cond: () => boolean) => {
  for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(cond());
};

test("greets the browser, passes the sim's state and samples, refuses other origins", async () => {
  const server = await startLinkServer({ helper: "TEST HELPER", port: 0 });
  try {
    server.setSim("PRETEND SIM");
    server.sendSample(sample);
    const a = open(server.port, "http://localhost:5173");
    await until(() => a.got.length === 3);
    assert.deepEqual(a.got.map((m) => m.type), ["hello", "sim", "sample"]);

    server.sendSample({ ...sample, gsKt: 12 });
    await until(() => a.got.length === 4);
    assert.equal((a.got[3] as SampleMessage).gsKt, 12);

    server.setSim(null);
    await until(() => a.got.length === 5);
    assert.deepEqual(a.got[4], { type: "sim", connected: false, name: null });

    // Messages from the browser are ignored; the connection stays up.
    a.ws.send("hello?");
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(a.ws.readyState, WebSocket.OPEN);

    const bad = open(server.port, "https://evil.example");
    const refused = await new Promise<boolean>((r) => {
      bad.ws.on("error", () => r(true));
      bad.ws.on("open", () => r(false));
    });
    assert.equal(refused, true);
    assert.equal(server.clientCount(), 1);
    a.ws.close();
  } finally {
    await server.close();
  }
});
