import assert from "node:assert/strict";
import { test } from "node:test";
import { greatCircleNm, pretendFlight, TOUCHDOWN_FPM, type Place } from "../src/profile.ts";

const KMEM: Place = { lat: 35.0424, lon: -89.9767, elevFt: 341 };
const EDDP: Place = { lat: 51.4239, lon: 12.2364, elevFt: 465 };
const KBNA: Place = { lat: 36.1245, lon: -86.6782, elevFt: 599 };

for (const [name, to] of [["long haul", EDDP], ["short hop", KBNA]] as const) {
  test(`pretend flight, ${name}: gate to gate in order`, () => {
    const f = pretendFlight({ from: KMEM, to, startTime: 0 });
    const order = f.phases.map((p) => p.name);
    assert.deepEqual(order, ["gate", "engine start", "taxi out", "takeoff", "climb", "cruise", "descent", "landing", "taxi in", "on blocks", "parked"]);

    const first = f.at(0);
    assert.equal(first.onGround, true);
    assert.equal(first.parkingBrake, true);
    assert.equal(first.enginesRunning, 0);
    assert.ok(greatCircleNm(KMEM, first) < 0.1);

    const last = f.at(f.totalSec + 600);
    assert.ok(greatCircleNm(to, last) < 0.5, "ends at the destination");
    assert.equal(last.parkingBrake, true);
    assert.equal(last.enginesRunning, 0);
    assert.equal(last.gsKt, 0);

    let prevFuel = Infinity;
    let maxAlt = 0;
    for (let t = 0; t <= f.totalSec; t += 30) {
      const s = f.at(t);
      assert.ok(s.fuelKg <= prevFuel + 1, "fuel only goes down");
      prevFuel = s.fuelKg;
      maxAlt = Math.max(maxAlt, s.altFt);
      assert.equal(s.simTime, t * 1000);
    }
    assert.ok(prevFuel > 10_000, "lands with the reserve");
    assert.ok(maxAlt > 6_000 && maxAlt <= 35_000);
  });
}

test("the touchdown rate appears at touchdown, not before", () => {
  const f = pretendFlight({ from: KMEM, to: EDDP, startTime: 0 });
  const landing = f.phases.find((p) => p.name === "landing")!;
  assert.equal(f.at(landing.start - 1).touchdownFpm, null);
  assert.equal(f.at(landing.start - 1).onGround, false);
  assert.equal(f.at(landing.start + 1).touchdownFpm, TOUCHDOWN_FPM);
  assert.equal(f.at(landing.start + 1).onGround, true);
});

test("climbs, cruises and descends at plausible rates", () => {
  const f = pretendFlight({ from: KMEM, to: EDDP, startTime: 0 });
  const mid = (n: string) => {
    const p = f.phases.find((x) => x.name === n)!;
    return f.at((p.start + p.end) / 2);
  };
  assert.ok(mid("climb").vsFpm > 1_000);
  assert.equal(mid("cruise").vsFpm, 0);
  assert.equal(mid("cruise").altFt, 35_000);
  assert.ok(mid("cruise").gsKt === 480);
  assert.ok(mid("descent").vsFpm < -1_000);
  assert.ok(mid("taxi out").gsKt > 0 && mid("taxi out").onGround);
});
