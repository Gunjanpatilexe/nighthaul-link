import assert from "node:assert/strict";
import { test } from "node:test";
import { NEW_MEMORY, SIMVARS, simName, toSample, type SimValues } from "../src/sim.ts";

const parked: SimValues = {
  "PLANE LATITUDE": 35.04,
  "PLANE LONGITUDE": -89.98,
  "PLANE ALTITUDE": 341.4,
  "GROUND VELOCITY": 0.2,
  "PLANE HEADING DEGREES TRUE": 361.6,
  "VERTICAL SPEED": 0,
  "FUEL TOTAL QUANTITY WEIGHT": 100_000,
  "SIM ON GROUND": 1,
  "BRAKE PARKING POSITION": 1,
  "NUMBER OF ENGINES": 2,
  "GENERAL ENG COMBUSTION:1": 0,
  "GENERAL ENG COMBUSTION:2": 0,
  "GENERAL ENG COMBUSTION:3": 1, // the 777 has no engine 3: ignored
  "GENERAL ENG COMBUSTION:4": 0,
  "PLANE TOUCHDOWN NORMAL VELOCITY": 0,
  "ZULU YEAR": 2026,
  "ZULU MONTH OF YEAR": 12,
  "ZULU DAY OF MONTH": 6,
  "ZULU TIME": 3_600.5,
};

test("every value is read once, in a fixed order", () => {
  assert.equal(new Set(SIMVARS.map(([n]) => n)).size, SIMVARS.length);
  assert.deepEqual(Object.keys(parked).sort(), SIMVARS.map(([n]) => n).sort());
});

test("converts the sim's values to the message's units", () => {
  const { sample } = toSample(parked, "PMDG 777F", NEW_MEMORY);
  assert.ok(sample);
  assert.equal(sample.fuelKg, 45_359);
  assert.equal(sample.hdgTrue, 2);
  assert.equal(sample.altFt, 341);
  assert.equal(sample.enginesRunning, 0);
  assert.equal(sample.parkingBrake, true);
  assert.equal(sample.simTime, Date.UTC(2026, 11, 6, 1, 0, 0, 500));
  assert.equal(sample.touchdownFpm, null);
  const running = toSample({ ...parked, "GENERAL ENG COMBUSTION:1": 1, "GENERAL ENG COMBUSTION:2": 1 }, "PMDG 777F", NEW_MEMORY);
  assert.equal(running.sample?.enginesRunning, 2);
});

test("keeps the landing rate from the moment of touchdown", () => {
  let m = NEW_MEMORY;
  m = toSample({ ...parked, "SIM ON GROUND": 0, "VERTICAL SPEED": -700 }, "", m).memory;
  m = toSample({ ...parked, "SIM ON GROUND": 0, "VERTICAL SPEED": -180 }, "", m).memory;
  const td = toSample({ ...parked, "PLANE TOUCHDOWN NORMAL VELOCITY": 2.5 }, "", m);
  assert.equal(td.sample?.touchdownFpm, -150);
  const later = toSample({ ...parked, "PLANE TOUCHDOWN NORMAL VELOCITY": 2.5 }, "", td.memory);
  assert.equal(later.sample?.touchdownFpm, -150, "stays until the next landing");
  // Without the sim's value, the last airborne vertical speed is used.
  const fallback = toSample(parked, "", toSample({ ...parked, "SIM ON GROUND": 0, "VERTICAL SPEED": -220 }, "", NEW_MEMORY).memory);
  assert.equal(fallback.sample?.touchdownFpm, -220);
});

test("sends nothing from the main menu, and names the sim", () => {
  assert.equal(toSample({ ...parked, "PLANE LATITUDE": 0, "PLANE LONGITUDE": 0 }, "", NEW_MEMORY).sample, null);
  assert.equal(simName(11), "MSFS 2020");
  assert.equal(simName(12), "MSFS 2024");
});
