import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM } from "../constants";
import { createEphemeris, type EphemerisManifest } from "../ephem/ephemeris";
import { sceneFromEcliptic } from "../frames";
import { parseUtc } from "../time/scales";
import { FAMOUS_VIEWS, famousCamera, offeredViews } from "./famous";
import { createOrbit, eyeOffset } from "./orbit";

// T-247 (VN-TIM-006): famous views on the shipped ephemeris (F3).

const dir = new URL("../../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;

async function positions(t: number, ids: number[]) {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  await eph.load(t, ids);
  const buf = new Float64Array(6);
  return {
    eph,
    pos: (id: number, tt: number) =>
      id === 10 ? new Float64Array(3) : eph.state(id, tt, buf) === "ok" ? buf.slice(0, 3) : null,
  };
}

const view = (id: string) => FAMOUS_VIEWS.find((v) => v.id === id)!;

describe("famous views", () => {
  it("VN-TIM-006: Pale Blue Dot: 1990-02-14, the camera at Voyager 1 about 40 AU out, looking at Earth", async () => {
    const v = view("pale-blue-dot");
    const t = parseUtc(v.utc);
    const { pos } = await positions(t, [-31, 399]);
    const r = famousCamera(v, pos)!;
    expect(r.t).toBe(t);
    expect(r.camera.target).toBe(399);
    // the eye, from the subject along the camera's angles, lands on Voyager 1 (within 1 km)
    const eye = eyeOffset(createOrbit(r.camera.distanceKm, r.camera.azimuth, r.camera.elevation), new Float64Array(3));
    const e = pos(399, t)!;
    const want = sceneFromEcliptic(
      [...pos(-31, t)!].map((x, i) => x - e[i]!),
      new Float64Array(3),
    );
    for (let k = 0; k < 3; k++) expect(Math.abs(eye[k]! - want[k]!)).toBeLessThan(1);
    // NASA: about 6 billion km (40 AU) from Earth
    expect(r.camera.distanceKm / AU_KM).toBeGreaterThan(39);
    expect(r.camera.distanceKm / AU_KM).toBeLessThan(42);
  });

  it("VN-TIM-006: the Day the Earth Smiled looks at Earth from Cassini at Saturn, about 9.6 AU away", async () => {
    const v = view("earth-smiled");
    const t = parseUtc(v.utc);
    const { pos } = await positions(t, [-82, 699, 399]);
    const r = famousCamera(v, pos)!;
    expect(r.camera.target).toBe(399);
    const c = pos(-82, t)!;
    const s = pos(699, t)!;
    expect(Math.hypot(c[0]! - s[0]!, c[1]! - s[1]!, c[2]! - s[2]!)).toBeLessThan(2e6); // Cassini at Saturn
    expect(r.camera.distanceKm / AU_KM).toBeGreaterThan(9);
    expect(r.camera.distanceKm / AU_KM).toBeLessThan(10.5);
  });

  it("VN-TIM-006: a view whose spacecraft is not stored is not offered (Earthrise: no Apollo 8 command module)", async () => {
    const { eph } = await positions(0, [399]);
    const has = (id: number, t: number) =>
      eph.has(id) &&
      (() => {
        const c = eph.coverage(id);
        return c !== null && t >= c.start && t <= c.end;
      })();
    expect(offeredViews(has).map((v) => v.id)).toEqual(["pale-blue-dot", "earth-smiled"]);
    expect(famousCamera(view("earthrise"), () => new Float64Array(3))).toBeNull();
    for (const v of FAMOUS_VIEWS) expect(v.text.length).toBeGreaterThan(40);
  });
});
