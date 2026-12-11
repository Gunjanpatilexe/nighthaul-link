/**
 * The pretend sim's flight: a made-up but plausible widebody freighter flight between two airports,
 * as the samples the real helper would send. Pure, so it can be tested and replayed at any speed.
 */
import type { SampleMessage } from "./protocol.ts";

export interface Place {
  lat: number;
  lon: number;
  elevFt: number;
}

export interface PretendOptions {
  from: Place;
  to: Place;
  /** Sim time at the start, ms since 1970. */
  startTime: number;
  cruiseFt?: number;
  cruiseKt?: number;
  title?: string;
}

export type PhaseName = "gate" | "engine start" | "taxi out" | "takeoff" | "climb" | "cruise" | "descent" | "landing" | "taxi in" | "on blocks" | "parked";

interface Segment {
  name: PhaseName;
  sec: number;
  gs: [number, number];
  alt: [number, number] | null;
  onGround: boolean;
  brake: boolean;
  engines: number;
  /** Does this segment move the aircraft along the route? Taxiing stays at the airport. */
  along: boolean;
  burnKgH: number;
}

export interface PretendFlight {
  readonly totalSec: number;
  readonly distanceNm: number;
  readonly startFuelKg: number;
  readonly phases: readonly { name: PhaseName; start: number; end: number }[];
  /** The sample at t seconds after the start; past the end the aircraft stays parked. */
  at(t: number): SampleMessage;
}

const R_NM = 3440.065;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function greatCircleNm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pointAlong(a: Place, b: Place, f: number): { lat: number; lon: number } {
  const δ = greatCircleNm(a, b) / R_NM;
  if (δ === 0) return { lat: a.lat, lon: a.lon };
  const [φ1, λ1, φ2, λ2] = [rad(a.lat), rad(a.lon), rad(b.lat), rad(b.lon)];
  const A = Math.sin((1 - f) * δ) / Math.sin(δ);
  const B = Math.sin(f * δ) / Math.sin(δ);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) };
}

function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const [φ1, φ2, Δλ] = [rad(a.lat), rad(b.lat), rad(b.lon - a.lon)];
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

const nmOf = (s: Segment) => (s.along ? (((s.gs[0] + s.gs[1]) / 2) * s.sec) / 3600 : 0);
const CLIMB_FPM = 2200;
const DESCENT_FPM = 2000;
export const TOUCHDOWN_FPM = -150;
const RESERVE_KG = 12_000;

function segments(from: Place, to: Place, cruiseFt: number, cruiseKt: number, distanceNm: number): Segment[] {
  const ground = { onGround: true, alt: null, along: false, burnKgH: 1_200 } as const;
  const head: Segment[] = [
    { ...ground, name: "gate", sec: 60, gs: [0, 0], brake: true, engines: 0, burnKgH: 0 },
    { ...ground, name: "engine start", sec: 90, gs: [0, 0], brake: true, engines: 2 },
    { ...ground, name: "taxi out", sec: 360, gs: [15, 15], brake: false, engines: 2 },
    { ...ground, name: "takeoff", sec: 40, gs: [15, 160], along: true, brake: false, engines: 2, burnKgH: 14_000 },
    { name: "climb", sec: ((cruiseFt - from.elevFt) / CLIMB_FPM) * 60, gs: [160, cruiseKt], alt: [from.elevFt, cruiseFt], onGround: false, along: true, brake: false, engines: 2, burnKgH: 11_000 },
  ];
  const tail: Segment[] = [
    { name: "descent", sec: ((cruiseFt - to.elevFt) / DESCENT_FPM) * 60, gs: [cruiseKt, 150], alt: [cruiseFt, to.elevFt], onGround: false, along: true, brake: false, engines: 2, burnKgH: 2_500 },
    { ...ground, name: "landing", sec: 35, gs: [150, 20], along: true, brake: false, engines: 2 },
    { ...ground, name: "taxi in", sec: 300, gs: [15, 15], brake: false, engines: 2 },
    { ...ground, name: "on blocks", sec: 30, gs: [0, 0], brake: true, engines: 2 },
  ];
  const fixedNm = [...head, ...tail].reduce((n, s) => n + nmOf(s), 0);
  const cruiseSec = Math.max(0, ((distanceNm - fixedNm) / cruiseKt) * 3600);
  return [...head, { name: "cruise", sec: cruiseSec, gs: [cruiseKt, cruiseKt], alt: [cruiseFt, cruiseFt], onGround: false, along: true, brake: false, engines: 2, burnKgH: 7_000 }, ...tail];
}

export function pretendFlight(opts: PretendOptions): PretendFlight {
  const { from, to, startTime, cruiseKt = 480, title = "PRETEND 777F" } = opts;
  const distanceNm = greatCircleNm(from, to);
  // Short routes cruise lower, so the climb and descent fit in the distance.
  let cruiseFt = opts.cruiseFt ?? 35_000;
  let segs = segments(from, to, cruiseFt, cruiseKt, distanceNm);
  while (cruiseFt > 6_000 && segs.reduce((n, s) => n + nmOf(s), 0) > distanceNm + 0.5) {
    cruiseFt -= 1_000;
    segs = segments(from, to, cruiseFt, cruiseKt, distanceNm);
  }
  const flownNm = segs.reduce((n, s) => n + nmOf(s), 0);
  const scale = flownNm > 0 ? distanceNm / flownNm : 1; // exact arrival even when the route is very short

  const phases: { name: PhaseName; start: number; end: number }[] = [];
  let t = 0;
  for (const s of segs) {
    phases.push({ name: s.name, start: t, end: t + s.sec });
    t += s.sec;
  }
  const totalSec = t;
  const burnKg = segs.reduce((kg, s) => kg + (s.burnKgH * s.sec) / 3600, 0);
  const startFuelKg = Math.round(burnKg + RESERVE_KG);
  const touchdownAt = phases.find((p) => p.name === "landing")!.start;
  const dest = { lat: to.lat, lon: to.lon };

  function at(tIn: number): SampleMessage {
    const tt = Math.max(0, tIn);
    let nm = 0;
    let fuel = startFuelKg;
    let i = 0;
    for (; i < segs.length; i++) {
      const s = segs[i]!;
      const p = phases[i]!;
      if (tt < p.end || i === segs.length - 1) break;
      nm += nmOf(s);
      fuel -= (s.burnKgH * s.sec) / 3600;
    }
    const parked = tt >= totalSec;
    const s = segs[i]!;
    const p = phases[i]!;
    const dt = parked ? s.sec : Math.min(tt - p.start, s.sec);
    const f = s.sec > 0 ? dt / s.sec : 1;
    const gs = parked ? 0 : s.gs[0] + (s.gs[1] - s.gs[0]) * f;
    if (s.along) nm += ((s.gs[0] + gs) / 2) * (dt / 3600);
    fuel -= (s.burnKgH * dt) / 3600;
    const frac = Math.min(1, (nm * scale) / distanceNm || 0);
    const pos = pointAlong(from, to, frac);
    const altFt = s.alt ? s.alt[0] + (s.alt[1] - s.alt[0]) * f : frac >= 0.5 ? to.elevFt : from.elevFt;
    const vsFpm = s.alt && s.sec > 0 ? ((s.alt[1] - s.alt[0]) / s.sec) * 60 : 0;
    const ahead = frac < 1 ? pointAlong(from, to, Math.min(1, frac + 0.001)) : null;
    return {
      type: "sample",
      lat: pos.lat,
      lon: pos.lon,
      altFt: Math.round(altFt),
      gsKt: Math.round(gs),
      hdgTrue: Math.round(ahead ? bearing(pos, ahead) : bearing(from, dest)),
      vsFpm: Math.round(vsFpm),
      fuelKg: Math.round(fuel),
      onGround: s.onGround,
      parkingBrake: parked || s.brake,
      enginesRunning: parked ? 0 : s.engines,
      title,
      simTime: startTime + Math.round(tt * 1000),
      touchdownFpm: tt >= touchdownAt ? TOUCHDOWN_FPM : null,
    };
  }

  return { totalSec, distanceNm, startFuelKg, phases: [...phases, { name: "parked", start: totalSec, end: Infinity }], at };
}
