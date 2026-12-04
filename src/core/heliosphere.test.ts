import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import {
  BOUNDARIES,
  boundary,
  boundaryFade,
  boundaryLabel,
  boundaryLabelPoint,
  boundaryMesh,
  boundaryRadiusAu,
  NOSE,
  OORT_LABEL,
  OORT_SEED,
  oortCloud,
  oortFade,
} from "./heliosphere";
import { QUALITY, QUALITY_TIERS } from "./quality";
import { parseUtc } from "./time/scales";

// T-129 (VN-EXT-025): the heliosphere and the Oort cloud as shells.

const dir = new URL("../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;

/** Unit direction (ecliptic J2000) from the Sun to a spacecraft, and its distance in AU, from the shipped ephemeris (F3). */
async function fromSun(id: number, iso: string): Promise<{ dir: number[]; au: number }> {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const t = parseUtc(iso);
  await eph.load(t, [10, id]);
  const sun = new Float64Array(6);
  const sc = new Float64Array(6);
  expect(eph.state(10, t, sun)).toBe("ok");
  expect(eph.state(id, t, sc)).toBe("ok");
  const d = [sc[0]! - sun[0]!, sc[1]! - sun[1]!, sc[2]! - sun[2]!];
  const r = Math.hypot(d[0]!, d[1]!, d[2]!);
  return { dir: d.map((v) => v / r), au: r / AU_KM };
}

describe("heliosphere and Oort cloud (VN-EXT-025)", () => {
  // Published crossings: Stone et al. 2005 (V1 TS, 94.0 AU), Stone et al. 2008 (V2 TS, 83.7 AU), Stone et al. 2013
  // (V1 HP, 121.6 AU), Stone et al. 2019 (V2 HP, 119.0 AU).
  const CROSSINGS = [
    { id: -31, iso: "2004-12-16T00:00:00Z", shell: "termination-shock", au: 94.0 },
    { id: -32, iso: "2007-08-30T00:00:00Z", shell: "termination-shock", au: 83.7 },
    { id: -31, iso: "2012-08-25T00:00:00Z", shell: "heliopause", au: 121.6 },
    { id: -32, iso: "2018-11-05T00:00:00Z", shell: "heliopause", au: 119.0 },
  ] as const;

  for (const c of CROSSINGS) {
    it(`VN-EXT-025: Voyager ${-c.id - 30} crossed the ${c.shell} where the shell is (${c.iso.slice(0, 10)}, ${c.au} AU)`, async () => {
      const v = await fromSun(c.id, c.iso);
      expect(Math.abs(v.au - c.au)).toBeLessThan(0.5); // the ephemeris agrees with the papers
      const r = boundaryRadiusAu(boundary(c.shell), v.dir);
      // An axisymmetric shell cannot follow the measured north-south asymmetry (about 10 AU at the shock), so within 10 percent.
      expect(Math.abs(r - c.au) / c.au).toBeLessThan(0.1);
    });
  }

  it("VN-EXT-025: the nose faces the interstellar wind and the heliosphere is longer tailward; the Oort cloud is round", () => {
    const n = NOSE;
    expect(Math.hypot(n[0]!, n[1]!, n[2]!)).toBeCloseTo(1, 12);
    const lon = ((Math.atan2(n[1]!, n[0]!) * 180) / Math.PI + 360) % 360;
    expect(lon).toBeCloseTo(255.7, 6); // McComas et al. 2015, IBEX interstellar helium inflow
    const tail = n.map((v) => -v);
    for (const id of ["termination-shock", "heliopause", "bow-wave"]) {
      const b = boundary(id);
      expect(boundaryRadiusAu(b, tail)).toBeGreaterThan(1.5 * boundaryRadiusAu(b, n));
    }
    for (const id of ["oort-inner", "oort-outer"]) {
      const b = boundary(id);
      expect(boundaryRadiusAu(b, tail)).toBe(boundaryRadiusAu(b, n));
    }
    // ordered outward at the nose
    const noses = BOUNDARIES.map((b) => boundaryRadiusAu(b, n));
    expect([...noses].sort((a, b) => a - b)).toEqual(noses);
    expect(boundaryRadiusAu(boundary("oort-inner"), n)).toBe(2_000);
    expect(boundaryRadiusAu(boundary("oort-outer"), n)).toBe(100_000);
  });

  it("VN-EXT-025: a shell mesh sits at the shell's radius, with how upwind each vertex is", () => {
    const b = boundary("heliopause");
    const m = boundaryMesh(b, 16, 24);
    expect(m.positions.length).toBe(3 * m.upwind.length);
    expect(m.index.length % 3).toBe(0);
    let maxIdx = 0;
    for (const i of m.index) maxIdx = Math.max(maxIdx, i);
    expect(maxIdx).toBe(m.upwind.length - 1);
    for (let k = 0; k < m.upwind.length; k++) {
      const p = [m.positions[3 * k]!, m.positions[3 * k + 1]!, m.positions[3 * k + 2]!];
      const r = Math.hypot(p[0]!, p[1]!, p[2]!);
      const u = p.map((v) => v / r);
      expect(r / AU_KM).toBeCloseTo(boundaryRadiusAu(b, u), 6);
      expect(m.upwind[k]!).toBeCloseTo(u[0]! * NOSE[0]! + u[1]! * NOSE[1]! + u[2]! * NOSE[2]!, 6);
    }
  });

  it("VN-EXT-025: shells show once the camera is out past them, and go before they shrink to a point", () => {
    const hp = boundary("heliopause");
    const r = hp.noseAu * AU_KM;
    expect(boundaryFade(hp, 30 * AU_KM)).toBe(0); // among the outer planets: not drawn around the camera
    expect(boundaryFade(hp, r)).toBe(0);
    expect(boundaryFade(hp, 5 * r)).toBe(1);
    const mid = boundaryFade(hp, 2 * r);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(boundaryFade(hp, 1e5 * r)).toBe(0);
    expect(boundaryFade(boundary("oort-outer"), 1e15)).toBe(1); // 32 pc: the Oort cloud is still a small ring
  });

  it("VN-EXT-025: label points lie on their shells, spread apart", () => {
    const p = new Float64Array(3);
    for (const b of BOUNDARIES) {
      boundaryLabelPoint(b, p);
      const r = Math.hypot(p[0]!, p[1]!, p[2]!);
      expect(r / AU_KM).toBeCloseTo(boundaryRadiusAu(b, [p[0]! / r, p[1]! / r, p[2]! / r]), 6);
      const c = (p[0]! * NOSE[0]! + p[1]! * NOSE[1]! + p[2]! * NOSE[2]!) / r;
      expect((Math.acos(Math.min(1, c)) * 180) / Math.PI).toBeCloseTo(b.labelDeg, 4);
    }
  });

  it("VN-EXT-025: labels name the boundary and its distance, estimated ones said so", () => {
    expect(boundaryLabel(boundary("heliopause"))).toBe("Heliopause · 120 AU");
    expect(boundaryLabel(boundary("termination-shock"))).toBe("Termination shock · 89 AU");
    expect(boundaryLabel(boundary("oort-outer"))).toBe("Oort cloud, outer edge (est.) · 100,000 AU (1.6 ly)");
    expect(() => boundary("nope")).toThrow();
  });
});

describe("Oort cloud as a population (VN-EXT-028)", () => {
  const N = 20_000;
  const pts = oortCloud(N, OORT_SEED);
  const rAu = (k: number) => Math.hypot(pts[3 * k]!, pts[3 * k + 1]!, pts[3 * k + 2]!) / AU_KM;

  it("VN-EXT-028: seeded and deterministic; a smaller count is a prefix of a larger one", () => {
    expect(pts.length).toBe(3 * N);
    expect(oortCloud(N, OORT_SEED)).toEqual(pts);
    expect(oortCloud(1000, OORT_SEED)).toEqual(pts.subarray(0, 3000));
    expect(oortCloud(100, OORT_SEED + 1)).not.toEqual(pts.subarray(0, 300));
  });

  it("VN-EXT-028: every comet lies between the published inner and outer edges", () => {
    const inner = boundary("oort-inner").noseAu;
    const outer = boundary("oort-outer").noseAu;
    for (let k = 0; k < N; k++) {
      expect(rAu(k)).toBeGreaterThanOrEqual(inner);
      expect(rAu(k)).toBeLessThanOrEqual(outer);
    }
  });

  it("VN-EXT-028: number density falls with distance", () => {
    // comets per cubic AU in log-spaced shells, each well populated
    const edges = [2_000, 5_000, 12_000, 30_000, 100_000];
    const count = new Array<number>(edges.length - 1).fill(0);
    for (let k = 0; k < N; k++) {
      const r = rAu(k);
      for (let i = 0; i < count.length; i++) if (r >= edges[i]! && r < edges[i + 1]!) count[i]!++;
    }
    const density = count.map((c, i) => c / (edges[i + 1]! ** 3 - edges[i]! ** 3));
    for (let i = 1; i < density.length; i++) expect(density[i]!).toBeLessThan(density[i - 1]! / 3);
    for (const c of count) expect(c).toBeGreaterThan(200);
  });

  it("VN-EXT-028: the inner (Hills) cloud is flattened toward the ecliptic, the outer cloud round", () => {
    // mean |sin(ecliptic latitude)|: 0.5 for a round cloud
    const meanSinLat = (lo: number, hi: number) => {
      let s = 0;
      let n = 0;
      for (let k = 0; k < N; k++) {
        const r = rAu(k);
        if (r < lo || r >= hi) continue;
        s += Math.abs(pts[3 * k + 2]!) / (r * AU_KM);
        n++;
      }
      return s / n;
    };
    expect(meanSinLat(2_000, 5_000)).toBeLessThan(0.3);
    expect(Math.abs(meanSinLat(30_000, 100_000) - 0.5)).toBeLessThan(0.03);
  });

  it("VN-EXT-028: point count rises with the quality tier and stays within budget", () => {
    for (let i = 1; i < QUALITY_TIERS.length; i++)
      expect(QUALITY[QUALITY_TIERS[i]!].oortComets).toBeGreaterThan(QUALITY[QUALITY_TIERS[i - 1]!].oortComets);
    expect(QUALITY.high.oortComets).toBeLessThanOrEqual(N); // never more than the small-body cloud's prefix logic would draw
    expect(QUALITY.low.oortComets).toBeGreaterThanOrEqual(2_000);
  });

  it("VN-EXT-028: fades in with the shells and is labelled as a model", () => {
    expect(oortFade(30 * AU_KM)).toBe(0);
    expect(oortFade(1_000 * AU_KM)).toBe(0);
    expect(oortFade(670_000 * AU_KM)).toBe(1);
    expect(oortFade(1e15)).toBe(1);
    expect(oortFade(1e20)).toBe(0);
    expect(OORT_LABEL).toMatch(/model/i);
    expect(OORT_LABEL).toMatch(/never observed/i);
  });
});
