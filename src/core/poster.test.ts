import { describe, expect, it } from "vitest";
import earthRef from "../../testdata/reference/399.json";
import neptuneRef from "../../testdata/reference/899.json";
import { AU_KM } from "./constants";
import { parseUtc } from "./time/scales";
import { POSTER_LENGTHS, POSTER_MARGIN_MM, posterName, posterStops, posterSvg } from "./poster";

// T-261 (VN-WEB-009): a printable true-scale strip of the planets' distances from the Sun on the date shown, as SVG
// for a chosen paper length, with the scale, the date and the credits.

type Sample = { t: number; x: number; y: number; z: number };
const norm = (s: Sample) => Math.hypot(s.x, s.y, s.z);

/** A state function that puts each body at a fixed heliocentric position. */
function fixed(pos: Record<number, [number, number, number]>) {
  return (id: number, _t: number, out: Float64Array) => {
    const p = pos[id];
    if (!p) return false;
    out.set([p[0], p[1], p[2], 0, 0, 0]);
    return true;
  };
}

/** The eight planets on the x axis at the given AU. */
const AU: Record<number, number> = { 199: 0.4, 299: 0.72, 399: 1, 499: 1.5, 599: 5.2, 699: 9.5, 799: 19.2, 899: 30 };
const onAxis = fixed(Object.fromEntries(Object.entries(AU).map(([id, au]) => [id, [au * AU_KM, 0, 0]])));

/** The x of each planet's dot in the SVG, by name. */
function dots(svg: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of svg.matchAll(/<circle [^>]*data-body="([^"]+)"[^>]*cx="([\d.]+)"/g)) out[m[1]!] = Number(m[2]);
  return out;
}

describe("printable scale strip", () => {
  it("VN-WEB-009: Neptune's distance that day spans the paper between the margins; the others in proportion", () => {
    const strip = posterStops(onAxis, 0, 297)!;
    expect(strip).not.toBeNull();
    const span = 297 - 2 * POSTER_MARGIN_MM;
    expect(strip.stops.map((s) => s.name)).toEqual([
      "Mercury",
      "Venus",
      "Earth",
      "Mars",
      "Jupiter",
      "Saturn",
      "Uranus",
      "Neptune",
    ]);
    for (const s of strip.stops) expect(s.mm).toBeCloseTo((span * AU[s.id]!) / 30, 9);
    expect(strip.kmPerMm).toBeCloseTo((30 * AU_KM) / span, 3);
  });

  it("VN-WEB-009: with F2 Horizons states, Earth sits near a thirtieth of the way to Neptune", () => {
    const earth = earthRef.samples[0]! as Sample;
    const neptune = neptuneRef.samples[0]! as Sample;
    const strip = posterStops(
      fixed({ 399: [earth.x, earth.y, earth.z], 899: [neptune.x, neptune.y, neptune.z] }),
      0,
      420,
    )!;
    const [e, n] = strip.stops;
    expect(n!.mm).toBeCloseTo(420 - 2 * POSTER_MARGIN_MM, 9);
    expect(e!.mm / n!.mm).toBeCloseTo(norm(earth) / norm(neptune), 12);
  });

  it("VN-WEB-009: none without Neptune; a planet whose position is not known is left out", () => {
    expect(posterStops(fixed({ 399: [AU_KM, 0, 0] }), 0, 297)).toBeNull();
    const strip = posterStops(fixed({ 399: [AU_KM, 0, 0], 899: [30 * AU_KM, 0, 0] }), 0, 297)!;
    expect(strip.stops.map((s) => s.name)).toEqual(["Earth", "Neptune"]);
  });

  it("VN-WEB-009: the SVG is the paper length in mm, the dots at the distances, with scale, date and credits", () => {
    const t = parseUtc("2026-01-01T00:00:00Z");
    const strip = posterStops(onAxis, t, 420)!;
    const svg = posterSvg(strip, t);
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"')).toBe(
      true,
    );
    expect(svg).toMatch(/ width="420mm" /);
    expect(svg).toMatch(/ viewBox="0 0 420 [\d.]+"/);
    const x = dots(svg);
    expect(Object.keys(x)).toHaveLength(9); // the Sun and the eight planets
    expect(x["Sun"]).toBe(POSTER_MARGIN_MM);
    for (const s of strip.stops) expect(x[s.name]! - POSTER_MARGIN_MM).toBeCloseTo(s.mm, 2);
    expect(x["Neptune"]).toBeCloseTo(420 - POSTER_MARGIN_MM, 2);
    expect(svg).toContain("2026-01-01");
    expect(svg).toContain("NASA/JPL Horizons");
    expect(svg).toContain("1 mm = ");
    expect(svg).toMatch(/1 AU = [\d.]+ mm/);
    expect(svg).toContain("30.0 AU"); // Neptune's distance read out
    expect(svg).toContain("not to scale"); // the dots' sizes
    // deterministic: the same strip makes the same bytes
    expect(posterSvg(strip, t)).toBe(svg);
  });

  it("VN-WEB-009: paper lengths offered, A4 first; file name has the date and length", () => {
    expect(POSTER_LENGTHS[0]).toEqual({ mm: 297, name: "A4 (297 mm)" });
    expect(POSTER_LENGTHS.map((p) => p.mm)).toContain(420);
    expect(posterName(parseUtc("2026-01-01T12:00:00Z"), 297)).toBe("vastness-strip-2026-01-01-297mm.svg");
  });
});
