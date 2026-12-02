// T-106: type 1 spacecraft clocks (SCLK kernels), following NAIF's "SCLK Required Reading" and SCTE01/SCEC01:
// encoded SCLK (ticks counted from the start of the first partition, across partitions) to and from ephemeris time,
// TDB seconds past J2000, by the piecewise-linear coefficient table. Parallel time must be TDB (time system 1, the
// default); a TDT clock throws, as no mission here uses one.

import { numbers, readTextKernel } from "./kernel.ts";

export interface Sclk {
  id: number;
  /** Ephemeris time (TDB s past J2000) of an encoded SCLK. */
  toEt(ticks: number): number;
  /** Encoded SCLK of an ephemeris time. */
  toTicks(et: number): number;
}

export function readSclk(text: string, id: number): Sclk {
  const pool = readTextKernel(text);
  const k = Math.abs(id);
  const type = numbers(pool, `SCLK_DATA_TYPE_${k}`)[0];
  if (type !== 1) throw new Error(`SCLK ${id}: data type ${type}`);
  const system = pool.has(`SCLK01_TIME_SYSTEM_${k}`) ? numbers(pool, `SCLK01_TIME_SYSTEM_${k}`)[0] : 1;
  if (system !== 1) throw new Error(`SCLK ${id}: parallel time system ${system} (only TDB is read)`);
  const moduli = numbers(pool, `SCLK01_MODULI_${k}`);
  // ticks per count of the most significant field
  const perCount = moduli.slice(1).reduce((a, b) => a * b, 1);
  const c = numbers(pool, `SCLK01_COEFFICIENTS_${k}`);
  if (c.length < 3 || c.length % 3 !== 0) throw new Error(`SCLK ${id}: coefficients`);
  const n = c.length / 3;
  const sclk = new Float64Array(n);
  const par = new Float64Array(n);
  const rate = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    sclk[i] = c[3 * i]!;
    par[i] = c[3 * i + 1]!;
    rate[i] = c[3 * i + 2]!;
    if (i > 0 && !(sclk[i]! >= sclk[i - 1]!)) throw new Error(`SCLK ${id}: coefficients out of order`);
  }
  const last = (a: Float64Array, x: number): number => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (a[mid]! <= x) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  return {
    id,
    toEt(ticks) {
      const i = last(sclk, ticks);
      return par[i]! + (rate[i]! * (ticks - sclk[i]!)) / perCount;
    },
    toTicks(et) {
      const i = last(par, et);
      return sclk[i]! + ((et - par[i]!) * perCount) / rate[i]!;
    },
  };
}
