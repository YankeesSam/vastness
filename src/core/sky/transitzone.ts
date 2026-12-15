import { AU_KM, BODIES } from "../constants.ts";
import { EXO_HOSTS, planetsOf } from "../exoplanets.ts";
import { NEIGHBOURS, neighbourPosition, type Neighbour } from "../neighbours.ts";

// T-283 (VN-SCN-027): Earth's transit zone (Kaltenegger and Faherty 2021, Nature 594, 505): the band of sky within the
// Sun's angular radius seen from 1 AU of the ecliptic, from which an observer sees Earth cross the Sun's disc. Seen
// from a star at ecliptic latitude b, Earth's orbit passes |b| from the Sun's centre (the star is so far that its
// direction from the Sun and from Earth is the same), so Earth transits when |b| is under the Sun's angular radius
// from Earth's distance. The stars inside are the named neighbours and the exoplanet hosts at their catalogue places
// (J2000; proper motion carries some in and out over centuries: Teegarden's Star enters in about 29 years, Ross 128
// left about 900 years ago, per the paper). Pure.

const DEG = Math.PI / 180;

/** VN-SCN-027: the zone's half-width, degrees: asin(R_sun / 1 AU) = 0.2665 (about 0.27). */
export const TRANSIT_HALF_WIDTH_DEG = Math.asin(BODIES[10].radiusKm / AU_KM) / DEG;

/** Ecliptic latitude (degrees) of an ecliptic J2000 vector (any length). */
export function eclipticLatitudeDeg(v: ArrayLike<number>): number {
  return Math.asin(Math.max(-1, Math.min(1, v[2]! / Math.hypot(v[0]!, v[1]!, v[2]!)))) / DEG;
}

/** Whether a direction (ecliptic J2000 vector) is inside the transit zone. */
export const inTransitZone = (v: ArrayLike<number>): boolean =>
  Math.abs(eclipticLatitudeDeg(v)) <= TRANSIT_HALF_WIDTH_DEG;

const at = new Float64Array(3);

/** Neighbour stars and exoplanet hosts inside the zone, nearest first (each once). */
export function transitZoneStars(
  list: readonly Neighbour[] = [...NEIGHBOURS, ...EXO_HOSTS],
): { star: Neighbour; latDeg: number; planets: number }[] {
  const seen = new Set<number>();
  const out: { star: Neighbour; latDeg: number; planets: number }[] = [];
  for (const s of list) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    neighbourPosition(s, at);
    if (!inTransitZone(at)) continue;
    out.push({ star: s, latDeg: eclipticLatitudeDeg(at), planets: planetsOf(s.id)?.planets.length ?? 0 });
  }
  return out.sort((a, b) => b.star.plxMas - a.star.plxMas);
}

/** VN-SCN-027: the zone's two edges as line segments of ecliptic J2000 unit vectors (6 numbers each), `n` per edge. */
export function transitZoneSegments(n = 360): Float64Array {
  const out = new Float64Array(2 * n * 6);
  const b = TRANSIT_HALF_WIDTH_DEG * DEG;
  let k = 0;
  for (const s of [1, -1])
    for (let i = 0; i < n; i++)
      for (const j of [i, i + 1]) {
        const l = (2 * Math.PI * j) / n;
        out[k++] = Math.cos(s * b) * Math.cos(l);
        out[k++] = Math.cos(s * b) * Math.sin(l);
        out[k++] = Math.sin(s * b);
      }
  return out;
}
