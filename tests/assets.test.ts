import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { OpalManifest } from "../tools/textures/opal";
import type { TopoManifest } from "../tools/topo/build";
import { jpegSize, verify, type TextureEntry, type TextureManifest } from "../tools/textures/fetch";

// T-062 (VN-SCN-006, VN-DOC-002): the body textures in public/textures match data/textures.json byte for byte,
// stay within their size budget, and are credited in docs/DATA_SOURCES.md and the app's credits.

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("data/textures.json", root), "utf8")) as TextureManifest;
/** T-257: Earth's night lights (data/nightlights.json) sit beside the body maps in public/textures. */
const night = JSON.parse(readFileSync(new URL("data/nightlights.json", root), "utf8")) as TextureEntry;
const entries = Object.entries(manifest.bodies);
const withNight: [string, TextureEntry][] = [...entries, ["night", night]];
/** Download budget: per texture and for all of them (they load only when a body is near, after the first frame). */
const MAX_BYTES = 1_100_000;
// 13 MB (T-167; 12 MB before): a guard of this suite, not a requirement (VN-PRF-004 asks that textures load after
// the first frame, each only when its body is near)
const MAX_TOTAL = 13_000_000;
/** T-126: the moons with a map (VN-EXT-023). */
const MOONS = [501, 502, 503, 504, 601, 602, 603, 604, 605, 606, 608];
/**
 * T-164: maps built by tools/maps from USGS mosaics (Pluto, Charon, Ceres; T-167: Triton and the Uranian moons;
 * tested in tools/maps/maps.test.ts).
 */
const BUILT = [701, 702, 703, 704, 705, 801, 901, 999, 20000001, 20000004];

describe("body textures", () => {
  it("VN-SCN-006: the planets (not the Sun) and the Moon each have a 2k equirectangular map", () => {
    const planets = entries.filter(([id]) => !MOONS.includes(Number(id)) && !BUILT.includes(Number(id)));
    expect(planets.map(([id]) => Number(id)).sort((a, b) => a - b)).toEqual([
      199, 299, 301, 399, 499, 599, 699, 799, 899,
    ]);
    for (const [, e] of planets) expect([e.width, e.height]).toEqual([2048, 1024]);
  });

  it("VN-EXT-023: the large moons of Jupiter and Saturn have equirectangular maps, each with its own credit", () => {
    // T-126: NASA 3D Resources has no larger copy (1440x720; Titan's haze 720x360). Not used from it: Triton and
    // Uranus's moons (black where unimaged; T-167 builds them from USGS with the gaps plain) and Charon's painted map
    // (T-164 builds Charon's from the New Horizons mosaic instead).
    const moons = entries.filter(([id]) => MOONS.includes(Number(id)));
    expect(moons.map(([id]) => Number(id)).sort((a, b) => a - b)).toEqual(MOONS);
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    for (const [id, e] of moons) {
      expect(e.width).toBe(2 * e.height);
      expect(e.width).toBe(id === "606" ? 720 : 1440);
      expect(e.url).toMatch(/^https:\/\/raw\.githubusercontent\.com\/nasa\/NASA-3D-Resources\/11ebb4ee\//);
      expect(sources).toContain(e.credit!);
    }
  });

  it("VN-DOC-002: every file in public/textures is in the manifest and matches it", () => {
    const files = readdirSync(new URL("public/textures/", root), { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => d.name)
      .sort();
    expect(files).toEqual(withNight.map(([, e]) => e.file).sort());
    for (const [, e] of withNight)
      expect(verify(e, readFileSync(new URL(`public/textures/${e.file}`, root)))).toEqual([]);
  });

  it("VN-PRF-004: each texture is under 1.1 MB and all under 13 MB (each loads only when its body is near)", () => {
    let total = 0;
    for (const [, e] of withNight) {
      expect(e.bytes).toBeLessThanOrEqual(MAX_BYTES);
      total += e.bytes;
    }
    expect(total).toBeLessThanOrEqual(MAX_TOTAL);
  });

  it("verify catches a changed byte and reads JPEG sizes", () => {
    const [, e] = entries[0]!;
    const b = new Uint8Array(readFileSync(new URL(`public/textures/${e.file}`, root)));
    expect(jpegSize(b)).toEqual({ width: 2048, height: 1024 });
    b[b.length - 3] = b[b.length - 3]! ^ 1;
    expect(verify(e, b).join()).toMatch(/sha256/);
    expect(jpegSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("VN-DOC-002: the licence and credit are recorded where people read them", () => {
    expect(manifest.licence).toMatch(/^CC BY 4\.0/);
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    expect(sources).toContain("Solar System Scope");
    expect(sources).toContain("public/textures");
    expect(sources).toContain(manifest.credit);
  });
});

describe("OPAL maps of the year (T-266)", () => {
  const opal = JSON.parse(readFileSync(new URL("data/opal.json", root), "utf8")) as OpalManifest;

  it("VN-EXT-037, VN-DOC-002: every map in public/textures/opal matches data/opal.json, fits the budget and is credited", () => {
    const files = readdirSync(new URL("public/textures/opal/", root)).sort();
    expect(files).toEqual(opal.maps.map((e) => e.file.replace(/^opal\//, "")).sort());
    for (const e of opal.maps) {
      expect(verify(e, readFileSync(new URL(`public/textures/${e.file}`, root)))).toEqual([]);
      expect(e.width).toBe(2 * e.height);
      expect(e.bytes).toBeLessThanOrEqual(MAX_BYTES);
    }
    // what OPAL did not image comes from the base map (D-045), and the sources say so
    expect(opal.projection).toContain("unimaged pixels from the planet's base map");
    // at least eight years of each of the four planets
    for (const id of [599, 699, 799, 899])
      expect(opal.maps.filter((e) => e.id === id).length).toBeGreaterThanOrEqual(8);
    expect(opal.licence).toMatch(/^CC BY 4\.0/);
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    expect(sources).toContain(opal.credit);
    expect(sources).toContain(opal.acknowledgement);
    const about = readFileSync(new URL("src/app/about/About.tsx", root), "utf8").replace(/\s+/g, " ");
    expect(about).toContain("Outer Planet Atmospheres Legacy");
    expect(about).toContain("doi:10.17909/T9G593");
  });
});

describe("topographic maps (T-111)", () => {
  const topo = JSON.parse(readFileSync(new URL("data/topo.json", root), "utf8")) as TopoManifest;
  const bodies = Object.values(topo.bodies);

  it("VN-SCN-006, VN-DOC-002: the five maps match their manifest, fit the texture budget and are credited", () => {
    expect(Object.keys(topo.bodies).map(Number)).toEqual([199, 299, 301, 399, 499]);
    expect(readdirSync(new URL("public/topo/", root)).sort()).toEqual(bodies.map((e) => e.file).sort());
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    for (const e of bodies) {
      expect(verify(e, readFileSync(new URL(`public/topo/${e.file}`, root)))).toEqual([]);
      expect([e.width, e.height]).toEqual([2048, 1024]);
      expect(e.bytes).toBeLessThanOrEqual(MAX_BYTES);
      expect(sources).toContain(e.credit);
    }
    // the range of the reduced grids is each body's own (2k cells average peaks down)
    expect(topo.bodies["499"]!.max).toBeGreaterThan(20_000);
    expect(topo.bodies["399"]!.min).toBeLessThan(-9500);
  });
});
