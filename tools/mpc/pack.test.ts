import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "../../src/core/ephem/ephemeris";
import { AU_KM } from "../../src/core/constants";
import {
  epochSeconds,
  packedEpochJd,
  packSmallBodies,
  POPULATIONS,
  readSmallBodies,
  smallBodyPosition,
} from "../../src/core/smallbodies/pack";
import { parseRecord, population, QUOTA, selectBodies, toBodies, type MpcRecord } from "./select";

const root = new URL("../../", import.meta.url);
const lines = readFileSync(new URL("testdata/mpc/sample.txt", root), "utf8").split("\n").filter(Boolean);
const records = lines.map((l) => parseRecord(l)!);
const pop = (id: string) => POPULATIONS[population(records.find((r) => r.id === id)!)]!.key;

describe("MPC orbits (T-105)", () => {
  it("VN-EXT-010: reads MPCORB columns and packed epochs", () => {
    expect(records[0]).toEqual({
      id: "00001",
      h: 3.34,
      epoch: "K2669",
      m: 274.41935,
      peri: 73.2942,
      node: 80.24863,
      i: 10.58803,
      e: 0.0796923,
      a: 2.7655526,
      oppositions: 127,
    });
    expect(parseRecord("")).toBeNull();
    expect(parseRecord(lines[0]!.slice(0, 8) + "     " + lines[0]!.slice(13))).toBeNull(); // no magnitude
    expect(packedEpochJd("K2669")).toBe(2_461_200.5); // 2026-06-09
    expect(packedEpochJd("J9611")).toBe(2_450_083.5); // 1996-01-01
    expect(packedEpochJd("K01AM")).toBe(2_452_204.5); // 2001-10-22
    expect(() => packedEpochJd("X0000")).toThrow(/bad packed epoch/);
  });

  it("VN-EXT-010: sorts Vesta, Hilda, Achilles, Eros and Pluto into their populations", () => {
    expect(["00004", "00153", "00588", "00433", "D4340"].map(pop)).toEqual([
      "main",
      "hilda",
      "trojan",
      "neo",
      "kuiper",
    ]);
  });

  it("VN-EXT-010: the brightest with two oppositions, every prefix in proportion", () => {
    const r = (id: string, a: number, h: number, oppositions = 5): MpcRecord => ({ ...records[1]!, id, a, h, e: 0.05, oppositions }); // prettier-ignore
    const pool = [
      ...Array.from({ length: 40 }, (_, k) => r(`m${k}`, 2.5, 10 + k)),
      ...Array.from({ length: 20 }, (_, k) => r(`t${k}`, 5.2, 10 + k)),
      r("one", 2.5, 1, 1),
      r("00001", 2.7, 1),
    ];
    const out = selectBodies(pool, [20, 0, 10, 0, 0, 0]);
    expect(out).toHaveLength(30);
    expect(out.slice(0, 15).filter((x) => x.a === 2.5)).toHaveLength(10);
    expect(out.some((x) => x.id === "one" || x.id === "00001")).toBe(false);
    expect(Math.max(...out.filter((x) => x.a === 5.2).map((x) => x.h))).toBe(19);
  });

  it("VN-EXT-010: packed Ceres stays within 0.001 au of Horizons at the epoch and 0.02 au over five years around it", async () => {
    const { bodies, epoch } = toBodies([records[0]!]);
    const t0 = epochSeconds(packedEpochJd(epoch));
    const s = readSmallBodies(packSmallBodies(bodies, t0).buffer as ArrayBuffer);
    const dir = new URL("public/ephem/", root);
    const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8")) as EphemerisManifest;
    const eph = createEphemeris(index, async (f) => readFileSync(new URL(f, dir)));
    const st = new Float64Array(6);
    const p = new Float64Array(3);
    const off = async (t: number) => {
      await eph.load(t, [20000001]);
      expect(eph.state(20000001, t, st)).toBe("ok");
      smallBodyPosition(s, 0, t, p);
      return Math.hypot(p[0]! - st[0]!, p[1]! - st[1]!, p[2]! - st[2]!) / AU_KM;
    };
    expect(await off(t0)).toBeLessThan(0.001);
    const year = 365.25 * 86400;
    for (const y of [-2.5, -1, 1, 2.5]) expect(await off(t0 + y * year)).toBeLessThan(0.02);
  });

  it("VN-EXT-010: eccentric orbits converge in the fixed number of steps (Kepler's equation holds)", () => {
    for (const e of [0, 0.3, 0.7, 0.9, 0.97])
      for (let k = 0; k < 64; k++) {
        const m = (k / 64) * 2 * Math.PI;
        const s = readSmallBodies(
          packSmallBodies([{ a: 2, e, i: 0, node: 0, peri: 0, m, pop: 0 }], 0).buffer as ArrayBuffer,
        );
        const p = new Float64Array(3);
        smallBodyPosition(s, 0, 0, p);
        const a = 2 * AU_KM;
        const E = Math.atan2(p[1]! / (a * Math.sqrt(1 - s.orbit[1]! ** 2)), p[0]! / a + s.orbit[1]!);
        const back = E - s.orbit[1]! * Math.sin(E);
        expect(Math.abs(Math.sin((back - m) / 2))).toBeLessThan(1e-3);
      }
  });

  it("VN-EXT-010, VN-PRF-004: the shipped file holds 50,000 bodies under 1 MB, the tiers' prefixes mixed", () => {
    const b = readFileSync(new URL("public/smallbodies/mpc.bin", root));
    expect(b.length).toBeLessThan(1_000_000);
    const s = readSmallBodies(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
    const meta = JSON.parse(readFileSync(new URL("data/smallbodies.json", root), "utf8")) as {
      epoch: string;
      count: number;
    };
    expect(s.n).toBe(50_000);
    expect(meta.count).toBe(s.n);
    expect(s.epoch).toBe(epochSeconds(Date.parse(`${meta.epoch}T00:00:00Z`) / 86_400_000 + 2_440_587.5));
    for (const prefix of [5000, 20_000]) {
      const c = QUOTA.map(() => 0);
      for (let k = 0; k < prefix; k++) c[s.pop[k]!]!++;
      c.forEach((x, p) => expect(Math.abs(x - (QUOTA[p]! * prefix) / 50_000)).toBeLessThan(3));
    }
    // MPCORB's terms: its header travels with the data
    const header = readFileSync(new URL("public/smallbodies/MPCORB-HEADER.txt", root), "utf8");
    expect(header.replace(/\s+/g, " ")).toContain("as long as this header is included");
    expect(header).toContain("https://www.minorplanetcenter.org/iau/MPCORB/MPCORB.DAT");
    expect(() => readSmallBodies(new ArrayBuffer(8))).toThrow(/not a small-body file/);
  });
});
