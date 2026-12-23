import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "../../core/ephem/ephemeris";
import { NO_FRAME } from "../../core/pathframe";
import { bodyToEcliptic } from "../../core/rotation";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { Speedometer } from "./Speedometer";

// T-290 (VN-SCN-033): the cosmic speedometer, on the shipped ephemeris (F3).

const read = (f: string) => readFileSync(`public/ephem/${f}`);
const T = parseUtc("2026-01-03T17:00:00Z"); // perihelion: 30.29 km/s (NASA Earth fact sheet)

afterEach(() => {
  cleanup();
  viewStore.getState().setPathFrame(NO_FRAME);
});

describe("speedometer (T-290)", () => {
  it("VN-SCN-033: stacks the turn at the latitude under the camera, the orbit, the Galaxy's turn and its own motion", async () => {
    const eph = createEphemeris(JSON.parse(read("manifest.json").toString("utf8")) as EphemerisManifest, async (f) =>
      read(f),
    );
    await eph.load(T, [399]);
    viewStore.getState().setTime(T);
    const s = new Float64Array(6);
    eph.state(399, T, s);
    const axes = new Float64Array(9);
    bodyToEcliptic(399, T, axes);
    // the camera 50,000 km out over 60 degrees north
    const [c, z] = [Math.cos(Math.PI / 3), Math.sin(Math.PI / 3)];
    const sun = Float64Array.from([0, 1, 2], (i) => s[i]! + 5e4 * (c * axes[3 * i]! + z * axes[3 * i + 2]!));
    render(<Speedometer eph={eph} place={{ ok: true, sun, airId: null, heightKm: 0 }} />);
    const row = (id: string) => document.querySelector(`[data-speed="${id}"]`)!.textContent;
    expect(row("spin")).toBe("Earth's turn at 60° north0.23 km/s");
    expect(row("orbit")).toBe("Earth around the Sun30.3 km/s");
    expect(row("galaxy")).toBe("The Sun around the Galaxy243 km/s");
    expect(row("cmb")).toMatch(/^The Galaxy through the universe55\d km\/s$/);
    fireEvent.click(screen.getByRole("button", { name: "Show the planets' corkscrew paths" }));
    expect(viewStore.getState().pathFrame).toEqual({ centre: 0, rotating: false });
    expect(viewStore.getState().layers.trails).toBe(true);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
