import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { C_KM_S } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { drawnAgo, SeenFromEarth } from "./SeenFromEarth";

// T-221 (VN-SCN-012): the panel says how long ago the drawn place was. An object moving straight away from Earth at
// v: tau solves d0 - v tau = c tau (its place at t - tau), so tau = d0 / (c + v).

function receding(d0: number, v: number): Ephemeris {
  return {
    has: () => true,
    coverage: () => null,
    state(id: number, t: number, out: Float64Array) {
      out.fill(0);
      if (id === -31) {
        out[0] = d0 + v * t;
        out[3] = v;
      }
      return "ok";
    },
  } as unknown as Ephemeris;
}

afterEach(cleanup);

describe("seen from Earth", () => {
  it("VN-SCN-012: the drawn place is one light-time ago, the object's motion over it included", () => {
    const d0 = 2.5e10; // about a light-day
    const v = 17;
    expect(drawnAgo(receding(d0, v), -31, 0)).toBeCloseTo(d0 / (C_KM_S + v), 5);
  });

  it("VN-SCN-012: the note names the time and says the read-outs stay where it is now", () => {
    render(<SeenFromEarth selection={-31} name="Voyager 1" eph={receding(C_KM_S * 3600, 0)} />);
    const p = screen.getByText(/Drawn where Earth sees it/);
    expect(p.textContent).toContain("at its place 1 h 00 m 00 s ago");
    expect(p.textContent).toContain("left Voyager 1");
    expect(p.dataset.drawnAgo).toBe("3600");
  });
});
