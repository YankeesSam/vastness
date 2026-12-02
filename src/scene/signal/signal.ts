import { C_KM_S } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";

// T-088 (VN-EXT-004): a command sent from Earth to a spacecraft and the spacecraft's reply. Light crosses a fixed
// inertial frame in a straight line at c, so the command leaves Earth's position at the send time and meets the
// spacecraft where the spacecraft is when it arrives (the light-time equation, solved by fixed-point iteration,
// which converges by a factor v/c per step); the reply leaves at once and meets Earth where Earth is when it lands.
// Earth's centre stands for the antenna: a ground station is at most 0.02 s of light from it.

/** Position (any inertial frame, km) at TDB time t into out[0..2]; false where there is none. */
export type PositionAt = (t: number, out: Float64Array) => boolean;

export interface Exchange {
  /** TDB seconds since J2000: sent from Earth, received by the spacecraft, reply received on Earth. */
  sent: number;
  up: number;
  down: number;
  /** Earth at `sent`, the spacecraft at `up`, Earth at `down`, km. */
  from: Float64Array;
  craft: Float64Array;
  back: Float64Array;
}

const TOL_S = 1e-6;
const MAX_ITER = 20;

/** Reception time of light leaving `p0` at t0 towards a target: t with |target(t) - p0| = c (t - t0). */
function receive(target: PositionAt, p0: Float64Array, t0: number, out: Float64Array): number | null {
  let t = t0;
  for (let i = 0; i < MAX_ITER; i++) {
    if (!target(t, out)) return null;
    const next = t0 + Math.hypot(out[0]! - p0[0]!, out[1]! - p0[1]!, out[2]! - p0[2]!) / C_KM_S;
    if (Math.abs(next - t) < TOL_S) {
      return target(next, out) ? next : null;
    }
    t = next;
  }
  return null;
}

/** The command sent at `sent` and its reply, or null where either position is missing along the way. */
export function exchange(earth: PositionAt, craft: PositionAt, sent: number): Exchange | null {
  const from = new Float64Array(3);
  const at = new Float64Array(3);
  const back = new Float64Array(3);
  if (!earth(sent, from)) return null;
  const up = receive(craft, from, sent, at);
  if (up === null) return null;
  const down = receive(earth, at, up, back);
  if (down === null) return null;
  return { sent, up, down, from, craft: at, back };
}

export type SignalPhase = "before" | "up" | "down" | "done";

/** Where the signal is at t (into out while it is on its way), and which leg it is on. */
export function signalAt(x: Exchange, t: number, out: Float64Array): SignalPhase {
  if (t < x.sent) return "before";
  if (t >= x.down) return "done";
  const [a, b, f] =
    t < x.up ? [x.from, x.craft, (t - x.sent) / (x.up - x.sent)] : [x.craft, x.back, (t - x.up) / (x.down - x.up)];
  for (let k = 0; k < 3; k++) out[k] = a[k]! + (b[k]! - a[k]!) * f;
  return t < x.up ? "up" : "down";
}

/** The store's record of a command: which spacecraft, and when it was sent (TDB seconds since J2000). */
export interface Command {
  craft: number;
  sent: number;
}

const EARTH = 399;

/**
 * The exchange for a command from the ephemeris (heliocentric ecliptic km): "loading" while a chunk it needs is on
 * its way (ask again), null where Earth or the spacecraft has no exact position along the way (VN-EPH-007).
 */
export function exchangeFor(eph: Pick<Ephemeris, "state">, cmd: Command): Exchange | "loading" | null {
  const s = new Float64Array(6);
  let loading = false;
  const at =
    (id: number): PositionAt =>
    (t, out) => {
      const st = eph.state(id, t, s);
      if (st === "loading") loading = true;
      if (st !== "ok") return false;
      out[0] = s[0]!;
      out[1] = s[1]!;
      out[2] = s[2]!;
      return true;
    };
  const x = exchange(at(EARTH), at(cmd.craft), cmd.sent);
  return x ?? (loading ? "loading" : null);
}
