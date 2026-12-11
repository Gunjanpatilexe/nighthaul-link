/**
 * Nighthaul Link protocol, version 1: what the helper on the sim PC sends to Nighthaul.
 *
 * This file is the original. nighthaul-link keeps an identical copy (src/protocol.ts), copied by
 * `npm run sync` there and checked by its tests, so it must stay free of imports and run both in
 * the browser and in Node. Messages travel one way, helper to browser, as JSON text.
 */

export const LINK_PROTOCOL = 1;
export const LINK_PORT = 47474;
export const LINK_URL = `ws://127.0.0.1:${LINK_PORT}`;

/** Sent once when the browser connects. */
export interface HelloMessage {
  type: "hello";
  protocol: number;
  /** Helper name and version, e.g. "NIGHTHAUL LINK 0.1.0". */
  helper: string;
}

/** Sent when the browser connects and whenever the sim connects or disconnects. */
export interface SimMessage {
  type: "sim";
  connected: boolean;
  /** The sim's name while connected ("MSFS 2024", "PRETEND SIM"), otherwise null. */
  name: string | null;
}

/** Sent about once a second while the sim is connected. */
export interface SampleMessage {
  type: "sample";
  /** Position in degrees, north and east positive. */
  lat: number;
  lon: number;
  /** Altitude above mean sea level, feet. */
  altFt: number;
  /** Ground speed, knots. */
  gsKt: number;
  /** True heading, degrees 0 to 360. */
  hdgTrue: number;
  /** Vertical speed, feet per minute, negative descending. */
  vsFpm: number;
  /** Total fuel on board, kilograms. */
  fuelKg: number;
  onGround: boolean;
  parkingBrake: boolean;
  /** How many engines are running. */
  enginesRunning: number;
  /** The aircraft's title in the sim. */
  title: string;
  /** The sim's UTC date and time, milliseconds since 1970. */
  simTime: number;
  /** Vertical speed at the last touchdown, from the sim, feet per minute (negative); null before one. */
  touchdownFpm: number | null;
}

export type LinkMessage = HelloMessage | SimMessage | SampleMessage;

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
const str = (v: unknown): v is string => typeof v === "string";

const isSample = (m: Record<string, unknown>): boolean =>
  num(m.lat) &&
  m.lat >= -90 &&
  m.lat <= 90 &&
  num(m.lon) &&
  m.lon >= -180 &&
  m.lon <= 180 &&
  num(m.altFt) &&
  num(m.gsKt) &&
  num(m.hdgTrue) &&
  num(m.vsFpm) &&
  num(m.fuelKg) &&
  bool(m.onGround) &&
  bool(m.parkingBrake) &&
  num(m.enginesRunning) &&
  str(m.title) &&
  num(m.simTime) &&
  (m.touchdownFpm === null || num(m.touchdownFpm));

/** A checked message, or null for anything malformed, unknown or too long. */
export function parseLinkMessage(raw: unknown): LinkMessage | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof m !== "object" || m === null || Array.isArray(m)) return null;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case "hello":
      return num(o.protocol) && str(o.helper) ? (o as unknown as HelloMessage) : null;
    case "sim":
      return bool(o.connected) && (o.name === null || str(o.name)) ? (o as unknown as SimMessage) : null;
    case "sample":
      return isSample(o) ? (o as unknown as SampleMessage) : null;
    default:
      return null;
  }
}
