// T-196 (VN-SCN-007): the galactic frame, so the Milky Way image (published in galactic coordinates) can be laid on
// the ecliptic J2000 sky. The Hipparcos Catalogue's definition in ICRS (ESA 1997, SP-1200 vol 1, sec 1.5.3): the
// north galactic pole at RA 192.85948, Dec +27.12825, and the north celestial pole at galactic longitude 122.93192.
// Unit vectors throughout; equatorial means ICRS axes (= equatorial J2000 here, frames.ts).

const D = Math.PI / 180;
const RA_NGP = 192.85948 * D;
const DEC_NGP = 27.12825 * D;
const L_NCP = 122.93192 * D;

/** Galactic (l, b) of an equatorial direction, by the spherical formulas of the definition. */
function lbOf(v: ArrayLike<number>): [number, number] {
  const dec = Math.asin(Math.max(-1, Math.min(1, v[2]!)));
  const ra = Math.atan2(v[1]!, v[0]!);
  const b = Math.asin(Math.sin(dec) * Math.sin(DEC_NGP) + Math.cos(dec) * Math.cos(DEC_NGP) * Math.cos(ra - RA_NGP));
  const l =
    L_NCP -
    Math.atan2(
      Math.cos(dec) * Math.sin(ra - RA_NGP),
      Math.sin(dec) * Math.cos(DEC_NGP) - Math.cos(dec) * Math.sin(DEC_NGP) * Math.cos(ra - RA_NGP),
    );
  return [l, b];
}

/** Row-major rotation, equatorial to galactic: column k is the galactic image of the k-th equatorial axis. */
const M: readonly number[] = (() => {
  const m = new Array<number>(9);
  for (let k = 0; k < 3; k++) {
    const e = [0, 0, 0];
    e[k] = 1;
    const [l, b] = lbOf(e);
    m[k] = Math.cos(b) * Math.cos(l);
    m[3 + k] = Math.cos(b) * Math.sin(l);
    m[6 + k] = Math.sin(b);
  }
  return m;
})();

/** Equatorial J2000 (ICRS axes) to galactic: x towards the Galactic Centre, z towards the north galactic pole. */
export function galacticFromEquatorial(v: ArrayLike<number>, out: Float64Array = new Float64Array(3)): Float64Array {
  const x = v[0]!;
  const y = v[1]!;
  const z = v[2]!;
  out[0] = M[0]! * x + M[1]! * y + M[2]! * z;
  out[1] = M[3]! * x + M[4]! * y + M[5]! * z;
  out[2] = M[6]! * x + M[7]! * y + M[8]! * z;
  return out;
}

/** Galactic to equatorial J2000 (the transpose). */
export function equatorialFromGalactic(v: ArrayLike<number>, out: Float64Array = new Float64Array(3)): Float64Array {
  const x = v[0]!;
  const y = v[1]!;
  const z = v[2]!;
  out[0] = M[0]! * x + M[3]! * y + M[6]! * z;
  out[1] = M[1]! * x + M[4]! * y + M[7]! * z;
  out[2] = M[2]! * x + M[5]! * y + M[8]! * z;
  return out;
}

/** Unit vector from a longitude and latitude in degrees (any spherical frame). */
export function unitFromLonLatDeg(
  lonDeg: number,
  latDeg: number,
  out: Float64Array = new Float64Array(3),
): Float64Array {
  const lon = lonDeg * D;
  const lat = latDeg * D;
  out[0] = Math.cos(lat) * Math.cos(lon);
  out[1] = Math.cos(lat) * Math.sin(lon);
  out[2] = Math.sin(lat);
  return out;
}

/** Longitude [0, 360) and latitude of a unit vector, degrees. */
export function lonLatDeg(v: ArrayLike<number>): [number, number] {
  const lon = Math.atan2(v[1]!, v[0]!) / D;
  return [lon < 0 ? lon + 360 : lon, Math.asin(Math.max(-1, Math.min(1, v[2]!))) / D];
}
