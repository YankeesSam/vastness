import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { EarthFromHere } from "./EarthFromHere";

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

afterEach(cleanup);

describe("Earth from here", () => {
  it("VN-INF-011: size, brightness and angle from the Sun, from a far planet", () => {
    // Neptune 30 AU on the far side of the Sun: Earth fully lit at 31 AU, V = 5 log10(31) - 3.99 = 3.47
    const eph = fakeEphemeris({ 10: [0, 0, 0, 0, 0, 0], 399: [AU, 0, 0, 0, 0, 0], 899: [-30 * AU, 0, 0, 0, 0, 0] });
    render(<EarthFromHere selection={899} name="Neptune" eph={eph} />);
    const dl = screen.getByLabelText("Earth seen from Neptune");
    expect(dl.textContent).toContain("magnitude 3.5, bright enough for the naked eye");
    expect(dl.textContent).toContain("0.0°"); // in line with the Sun: lost in its glare
    // 2 x 6371.0084 km / 31 AU = 2.75e-6 rad = 0.567 arcsec
    expect(dl.textContent).toContain("0.57″ across");
    expect(dl.textContent).not.toContain("crescent");
  });

  it("VN-INF-011: a crescent Earth notes the model's uncertainty", () => {
    const eph = fakeEphemeris({ 10: [0, 0, 0, 0, 0, 0], 399: [AU, 0, 0, 0, 0, 0], 301: [AU + 384_400, 0, 0, 0, 0, 0] });
    render(<EarthFromHere selection={301} name="the Moon" eph={eph} />);
    const dl = screen.getByLabelText("Earth seen from the Moon");
    expect(dl.textContent).toContain("1.90° across");
    expect(dl.textContent).toContain("crescent");
  });

  it("nothing without positions", () => {
    const { container } = render(<EarthFromHere selection={-61} name="Juno" eph={fakeEphemeris({})} />);
    expect(container.textContent).toBe("");
  });
});
