/**
 * What the helper reads from the sim, and how it becomes a sample. Pure, so it can be tested
 * without MSFS. The order of SIMVARS is the order SimConnect returns the values in.
 */
import type { SampleMessage } from "./protocol.ts";

/** [simulation variable, unit], all read as 64-bit numbers. The aircraft title is read last, as text. */
export const SIMVARS = [
  ["PLANE LATITUDE", "degrees"],
  ["PLANE LONGITUDE", "degrees"],
  ["PLANE ALTITUDE", "feet"],
  ["GROUND VELOCITY", "knots"],
  ["PLANE HEADING DEGREES TRUE", "degrees"],
  ["VERTICAL SPEED", "feet per minute"],
  ["FUEL TOTAL QUANTITY WEIGHT", "pounds"],
  ["SIM ON GROUND", "bool"],
  ["BRAKE PARKING POSITION", "bool"],
  ["NUMBER OF ENGINES", "number"],
  ["GENERAL ENG COMBUSTION:1", "bool"],
  ["GENERAL ENG COMBUSTION:2", "bool"],
  ["GENERAL ENG COMBUSTION:3", "bool"],
  ["GENERAL ENG COMBUSTION:4", "bool"],
  ["PLANE TOUCHDOWN NORMAL VELOCITY", "feet per second"],
  ["ZULU YEAR", "number"],
  ["ZULU MONTH OF YEAR", "number"],
  ["ZULU DAY OF MONTH", "number"],
  ["ZULU TIME", "seconds"],
] as const;

export type SimVarName = (typeof SIMVARS)[number][0];
export type SimValues = Record<SimVarName, number>;

/** What the helper remembers between samples: whether the aircraft was airborne, and the last touchdown. */
export interface TouchdownMemory {
  airborne: boolean;
  lastVsFpm: number;
  touchdownFpm: number | null;
}

export const NEW_MEMORY: TouchdownMemory = { airborne: false, lastVsFpm: 0, touchdownFpm: null };

const KG_PER_LB = 0.45359237;

/** The sim's name from SimConnect's version: 12 and later is MSFS 2024. */
export const simName = (versionMajor: number): string => (versionMajor >= 12 ? "MSFS 2024" : "MSFS 2020");

/**
 * One sample from the sim's values, or null while there is no aircraft to report (the main menu
 * puts the aircraft at 0°, 0°).
 */
export function toSample(v: SimValues, title: string, memory: TouchdownMemory): { sample: SampleMessage | null; memory: TouchdownMemory } {
  const onGround = v["SIM ON GROUND"] !== 0;
  let next = memory;
  if (!onGround) next = { ...memory, airborne: true, lastVsFpm: v["VERTICAL SPEED"] };
  else if (memory.airborne) {
    // Touchdown: the sim's own value, or the last airborne vertical speed if the sim hasn't set it yet.
    const tdFps = Math.abs(v["PLANE TOUCHDOWN NORMAL VELOCITY"]);
    next = { airborne: false, lastVsFpm: 0, touchdownFpm: -Math.round(tdFps > 0 ? tdFps * 60 : Math.abs(memory.lastVsFpm)) };
  }
  const lat = v["PLANE LATITUDE"];
  const lon = v["PLANE LONGITUDE"];
  if (Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6) return { sample: null, memory: next };
  const engines = Math.max(0, Math.min(4, Math.round(v["NUMBER OF ENGINES"])));
  const combustion = [v["GENERAL ENG COMBUSTION:1"], v["GENERAL ENG COMBUSTION:2"], v["GENERAL ENG COMBUSTION:3"], v["GENERAL ENG COMBUSTION:4"]];
  const simTime = Date.UTC(v["ZULU YEAR"], v["ZULU MONTH OF YEAR"] - 1, v["ZULU DAY OF MONTH"]) + Math.round(v["ZULU TIME"] * 1000);
  return {
    memory: next,
    sample: {
      type: "sample",
      lat,
      lon,
      altFt: Math.round(v["PLANE ALTITUDE"]),
      gsKt: Math.round(v["GROUND VELOCITY"]),
      hdgTrue: Math.round(((v["PLANE HEADING DEGREES TRUE"] % 360) + 360) % 360),
      vsFpm: Math.round(v["VERTICAL SPEED"]),
      fuelKg: Math.round(v["FUEL TOTAL QUANTITY WEIGHT"] * KG_PER_LB),
      onGround,
      parkingBrake: v["BRAKE PARKING POSITION"] !== 0,
      enginesRunning: combustion.slice(0, engines).filter((c) => c !== 0).length,
      title: title.slice(0, 256),
      simTime: Number.isFinite(simTime) ? simTime : Date.now(),
      touchdownFpm: next.touchdownFpm,
    },
  };
}
