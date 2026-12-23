import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "../../core/ephem/ephemeris";
import { NEIGHBOURS } from "../../core/neighbours";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { BeyondPanel } from "./BeyondPanel";

// T-284, T-285, T-291: the tab beyond the solar system, on the shipped ephemeris (F3).

const read = (f: string) => readFileSync(`public/ephem/${f}`);
const eph = createEphemeris(JSON.parse(read("manifest.json").toString("utf8")) as EphemerisManifest, async (f) =>
  read(f),
);
const T = parseUtc("2026-01-01T00:00:00Z");

afterEach(cleanup);
beforeEach(async () => {
  viewStore.getState().setTime(T);
  await eph.load(T, [-31, -32, -98]);
});

describe("beyond the solar system panel", () => {
  it("VN-SCN-028, VN-SCL-009: each probe's speed, encounters and year at 548 AU", async () => {
    render(<BeyondPanel ephemeris={Promise.resolve(eph)} />);
    await screen.findByLabelText("Escaping probes");
    const row = (kind: string, id: number) => document.querySelector(`[data-${kind}="${id}"]`)!.textContent!;
    expect(row("escape", -31)).toContain("16.6 km/s, 5.5 light-years in 100,000 years");
    expect(row("escape", -31)).toContain("Gliese 445: 1.9 light-years away, about the year 46,000");
    expect(row("escape", -98)).toContain("leaves it out");
    expect(row("sgl", -31)).toMatch(/^Voyager 1548 AU about 213\d$/);
    for (const id of [-32, -23, -24, -98]) expect(row("sgl", id)).toMatch(/548 AU about 2[12]\d\d$/);
  });

  it("VN-SCN-029: the two flybys with their published distances and times", () => {
    render(<BeyondPanel ephemeris={Promise.resolve(eph)} />);
    const list = screen.getByLabelText("Stellar flybys").textContent;
    expect(list).toContain("52,000 AU from the Sun, 70,000 years ago");
    expect(list).toContain("13,900 AU from the Sun, in 1.28 million years");
  });

  it("VN-SCL-009: the star the lens looks at is chosen from the neighbours", () => {
    render(<BeyondPanel ephemeris={Promise.resolve(eph)} />);
    const trappist = NEIGHBOURS.find((s) => s.name === "TRAPPIST-1")!;
    fireEvent.change(screen.getByLabelText("Star the lens looks at"), { target: { value: String(trappist.id) } });
    expect(viewStore.getState().lensStar).toBe(trappist.id);
  });
});
