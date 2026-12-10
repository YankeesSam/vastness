// T-231 (VN-INF-020, W-074): the asteroid belt's structure: a histogram of the shipped small bodies' semi-major axes
// and the places of Jupiter's mean-motion resonances, where the Kirkwood gaps are. An asteroid at a p:q resonance
// goes round the Sun p times while Jupiter goes round q times; by Kepler's third law its semi-major axis is
// a_J (q/p)^(2/3). Repeated tugs at the same places in its orbit stretch it until it crosses Mars' orbit or meets a
// planet, so few asteroids stay there.

/** Jupiter's semi-major axis, AU (JPL's approximate Keplerian elements, J2000: 5.20288700). */
export const JUPITER_A_AU = 5.202887;

export const BELT = { from: 2.0, to: 3.6, bin: 0.01 } as const;

export interface Resonance {
  /** Orbits of the asteroid per orbit of Jupiter: p:q. */
  p: number;
  q: number;
  a: number;
}

export const RESONANCES: readonly Resonance[] = (
  [
    [4, 1],
    [3, 1],
    [5, 2],
    [7, 3],
    [2, 1],
  ] as const
).map(([p, q]) => ({ p, q, a: JUPITER_A_AU * (q / p) ** (2 / 3) }));

const HEADER = 32;

/** The semi-major axes (AU) from a small-body file (src/core/smallbodies/pack.ts), without reading the rest. */
export function semiMajorAxes(buf: ArrayBuffer): Float32Array {
  const dv = new DataView(buf);
  if (buf.byteLength < HEADER || dv.getUint32(0, true) !== 0x42534e56) throw new RangeError("not a small-body file");
  const n = dv.getUint32(8, true);
  if (buf.byteLength !== HEADER + 15 * n) throw new RangeError("small-body file has the wrong length");
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) out[k] = dv.getFloat32(HEADER + 4 * k, true);
  return out;
}

/** Counts per bin from `from` (inclusive) to `to` (exclusive). */
export function histogram(
  a: ArrayLike<number>,
  from: number = BELT.from,
  to: number = BELT.to,
  bin: number = BELT.bin,
) {
  const n = Math.round((to - from) / bin);
  const counts = new Uint32Array(n);
  for (let k = 0; k < a.length; k++) {
    const i = Math.floor((a[k]! - from) / bin);
    if (i >= 0 && i < n) counts[i]!++;
  }
  return counts;
}

/**
 * How empty the gap at `a` is: the emptiest bin within 0.03 AU of it, against the mean of the bins 0.04 to 0.08 AU
 * either side (VN-INF-020). Below 1/3 is a clear gap.
 */
export function gapDepth(counts: Uint32Array, a: number, from: number = BELT.from, bin: number = BELT.bin): number {
  const at = (x: number) => Math.floor((x - from) / bin + 1e-9);
  let least = Infinity;
  for (let i = at(a - 0.03); i <= at(a + 0.03); i++) least = Math.min(least, counts[i] ?? Infinity);
  let sum = 0;
  let n = 0;
  for (const s of [-1, 1])
    for (let i = at(a + s * 0.04); s < 0 ? i >= at(a - 0.08) : i <= at(a + 0.08); i += s)
      if (counts[i] !== undefined) {
        sum += counts[i]!;
        n++;
      }
  return n > 0 && sum > 0 ? least / (sum / n) : NaN;
}
