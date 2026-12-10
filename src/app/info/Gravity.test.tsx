import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { viewStore } from "../store/view";
import { Gravity } from "./Gravity";

const AU = 149_597_870.7;

function fakeEphemeris(states: Record<number, number[]>): Ephemeris {
  return {
    has: (id: number) => id in states,
    coverage: () => null,
    state(id: number, _t: number, out: Float64Array) {
      const s = states[id];
      if (!s) return "outside";
      out.set(s);
      return "ok";
    },
  } as unknown as Ephemeris;
}

// Sun at rest; Earth 1 AU along x moving along y; the Moon 384,400 km beyond it
const SYSTEM = {
  10: [0, 0, 0, 0, 0, 0],
  399: [AU, 0, 0, 0, 29.78, 0],
  301: [AU + 384_400, 0, 0, 0, 30.8, 0],
};

afterEach(cleanup);

describe("Gravity", () => {
  it("VN-INF-013: a planet's Hill sphere and sphere of influence, to 3 figures", () => {
    render(<Gravity selection={399} name="Earth" eph={fakeEphemeris(SYSTEM)} units="km" />);
    const dl = screen.getByLabelText("Gravity of Earth");
    // 1 AU (398600.435507 / 3 / 132712440041.279419)^(1/3) = 1,496,557 km; (m / M)^(2/5) gives 924,647 km
    expect(dl.textContent).toContain("Hill sphere radius1,500,000 km");
    expect(dl.textContent).toContain("Sphere of influence925,000 km");
  });

  it("VN-INF-013: the Moon's spheres are about Earth", () => {
    render(<Gravity selection={301} name="the Moon" eph={fakeEphemeris(SYSTEM)} units="km" />);
    // 384,400 (4902.800118 / 3 / 398600.435507)^(1/3) = 61,520 km
    expect(screen.getByLabelText("Gravity of the Moon").textContent).toContain("Hill sphere radius61,500 km");
  });

  it("VN-INF-013: a spacecraft near Sun-Earth L2 is in the Sun's domain, near L2", () => {
    // L2 is about 1.51 million km beyond Earth (outside Earth's 1,497,000 km Hill sphere)
    const eph = fakeEphemeris({ ...SYSTEM, [-170]: [AU + 1_611_000, 0, 0, 0, 0, 0] });
    render(<Gravity selection={-170} name="James Webb Space Telescope" eph={eph} units="km" />);
    const dl = screen.getByLabelText("Gravity at James Webb Space Telescope");
    expect(dl.textContent).toContain("Inside the Hill sphere ofnone (the Sun's domain)");
    // about 100,000 km (L2 lies beyond the Earth-Moon barycentre, 4,700 km from Earth toward the Moon)
    expect(dl.textContent).toMatch(/Nearest Lagrange pointSun-Earth L2, (9\d|10\d),\d00 km/);
  });

  it("VN-INF-013: a spacecraft near Earth is inside Earth's Hill sphere", () => {
    const eph = fakeEphemeris({ ...SYSTEM, [-1]: [AU, 200_000, 0, 0, 0, 0] });
    render(<Gravity selection={-1} name="Craft" eph={eph} units="km" />);
    const dl = screen.getByLabelText("Gravity at Craft");
    expect(dl.textContent).toContain("Inside the Hill sphere ofEarth");
    expect(dl.textContent).not.toContain("Nearest Lagrange point");
  });

  it("nothing without positions", () => {
    const { container } = render(<Gravity selection={-61} name="Juno" eph={fakeEphemeris({})} units="km" />);
    expect(container.textContent).toBe("");
  });
});

describe("Hill sphere crossings", () => {
  it("VN-INF-014: on request, a spacecraft's entries and exits, each a button to that time", async () => {
    // a craft moving along y at 3 km/s straight through Earth (from 2000-01-02), over 20 days of data
    const t0 = 10 * 86400;
    const craft = (t: number) => [AU, 3 * (t - t0), 0, 0, 3, 0];
    const eph = {
      has: () => true,
      coverage: (id: number) => (id === -99 ? { start: 0, end: 20 * 86400 } : null),
      load: () => Promise.resolve(),
      state(id: number, t: number, out: Float64Array) {
        const s = id === -99 ? craft(t) : (SYSTEM as Record<number, number[]>)[id];
        if (!s) return "outside";
        out.set(s);
        return "ok";
      },
    } as unknown as Ephemeris;
    render(<Gravity selection={-99} name="Probe" eph={eph} units="km" crossings />);
    fireEvent.click(screen.getByRole("button", { name: "Find Hill sphere crossings" }));
    const list = await screen.findByRole("list", { name: "Hill sphere crossings" });
    const items = within(list).getAllByRole("listitem");
    // Earth's Hill sphere 1,496,557 km at 3 km/s: 5.77 days either side of day 10 (2000-01-11 12:00 TDB)
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^2000-01-0[56] \d\d:\d\d UTC: entered Earth's Hill sphere$/),
      expect.stringMatching(/^2000-01-1[67] \d\d:\d\d UTC: left Earth's Hill sphere$/),
    ]);
    // no Moon crossing: it passes 384,400 km from the Moon, outside its 61,500 km sphere
    fireEvent.click(within(items[0]!).getByRole("button"));
    expect(viewStore.getState().t).toBeLessThan(t0);
    expect(viewStore.getState().t).toBeGreaterThan(t0 - 6 * 86400);
  });

  it("VN-INF-014: not offered without the crossings prop", () => {
    render(<Gravity selection={399} name="Earth" eph={fakeEphemeris(SYSTEM)} units="km" />);
    expect(screen.queryByRole("button", { name: "Find Hill sphere crossings" })).toBeNull();
  });
});
