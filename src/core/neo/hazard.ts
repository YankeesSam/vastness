import { AU_KM } from "../constants";
import type { ScoutOrbit } from "./types";

// T-121 (VN-EXT-019): the drawing helpers for the impact hazard layer: a fireball marker's size from its estimated
// impact energy, a latitude and longitude on Earth's body-fixed axes, and a Scout sampled orbit as its ellipse.

const D2R = Math.PI / 180;

/** Marker size of a fireball, CSS px: 2 px at 0.01 kt, 1.5 px more per decade of impact energy, at most 10. */
export function fireballSizePx(impactKt: number): number {
  return Math.min(10, Math.max(2, 2 + 1.5 * Math.log10(impactKt / 0.01)));
}

/** A unit vector on Earth's body-fixed axes (x the prime meridian, z north) at latitude and east longitude, deg. */
export function latLonUnit(latDeg: number, lonDeg: number, out: Float64Array): Float64Array {
  const la = latDeg * D2R;
  const lo = lonDeg * D2R;
  out[0] = Math.cos(la) * Math.cos(lo);
  out[1] = Math.cos(la) * Math.sin(lo);
  out[2] = Math.sin(la);
  return out;
}

/**
 * The ellipse of a Scout orbit, n points at even eccentric anomaly from perihelion, heliocentric ecliptic J2000 km
 * (x, y, z per point). Null for an orbit that is not closed (e >= 1): those are not drawn.
 */
export function scoutOrbitPath(o: ScoutOrbit, n: number): Float64Array | null {
  const e = o.e;
  if (!(e >= 0 && e < 1) || !(o.q_au > 0)) return null;
  const a = (o.q_au / (1 - e)) * AU_KM;
  const b = a * Math.sqrt(1 - e * e);
  const [cn, sn] = [Math.cos(o.node_deg * D2R), Math.sin(o.node_deg * D2R)];
  const [cw, sw] = [Math.cos(o.peri_deg * D2R), Math.sin(o.peri_deg * D2R)];
  const [ci, si] = [Math.cos(o.i_deg * D2R), Math.sin(o.i_deg * D2R)];
  const P = [cn * cw - sn * sw * ci, sn * cw + cn * sw * ci, sw * si];
  const Q = [-cn * sw - sn * cw * ci, -sn * sw + cn * cw * ci, cw * si];
  const out = new Float64Array(3 * n);
  for (let k = 0; k < n; k++) {
    const E = (2 * Math.PI * k) / n;
    const x = a * (Math.cos(E) - e);
    const y = b * Math.sin(E);
    for (let c = 0; c < 3; c++) out[3 * k + c] = x * P[c]! + y * Q[c]!;
  }
  return out;
}
