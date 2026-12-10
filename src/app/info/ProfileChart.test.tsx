import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AU_KM } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { niceTop, linePath } from "../charts/LineChart";
import { viewStore } from "../store/view";
import { ProfileChart } from "./ProfileChart";

// T-229 (VN-INF-018): a made-up craft over 0..1000 s: 2 AU from the Sun, speed 10 km/s until t = 500 and 15 after
// (a step, as at a flyby); Earth at 1 AU.

const eph = {
  has: () => true,
  coverage: () => ({ start: 0, end: 1000 }),
  chunksAt: () => [],
  load: () => Promise.resolve(),
  state(id: number, t: number, out: Float64Array, o = 0) {
    out.fill(0, o, o + 6);
    out[o] = (id === 399 ? 1 : 2) * AU_KM;
    out[o + 4] = id === 399 ? 30 : t < 500 ? 10 : 15;
    return "ok";
  },
} as unknown as Ephemeris;

afterEach(cleanup);

describe("speed and distance chart (VN-INF-018)", () => {
  it("VN-INF-018: axis tops and line paths, broken at missing samples", () => {
    expect(niceTop(13.2)).toBe(15);
    expect(niceTop(290)).toBe(300);
    expect(niceTop(31)).toBe(40);
    expect(niceTop(0.7)).toBe(0.8);
    expect(niceTop(0.29)).toBe(0.3);
    const d = linePath([0, 1, 2, 3], [1, NaN, 1, 1], 0, 3, 2);
    expect(d.match(/M/g)!.length).toBe(2);
  });

  it("VN-INF-018: on request, two charts, a summary with dates, and a click moves the time", async () => {
    act(() => viewStore.getState().setTime(100));
    render(<ProfileChart selection={-32} name="Voyager 2" eph={eph} units="km" spacecraft />);
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Chart speed and distance" }));
    const speed = await screen.findByRole("img", { name: "Voyager 2: speed around the Sun" });
    expect(screen.getByRole("img", { name: "Voyager 2: distance from the Sun and from Earth" })).toBeTruthy();
    const summary = screen.getByRole("list", { name: "Chart summary" });
    expect(summary.textContent).toContain("Speed: least 10.000 km/s on 2000-01-01, greatest 15.000 km/s on 2000-01-01");
    expect(summary.textContent).toContain("From Earth: least 149,597,871 km");
    expect(speed.querySelector("[data-cursor]")).not.toBeNull();

    // a click at the right-hand edge of the plot goes to the end of the span
    speed.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 110 }) as DOMRect;
    fireEvent.click(speed, { clientX: 299 });
    expect(viewStore.getState().t).toBeCloseTo(1000, -1);
    fireEvent.click(summary.querySelectorAll("button")[0]!);
    expect(viewStore.getState().t).toBeLessThan(500);
  });

  it("VN-INF-018: Earth's chart has no Earth distance; spans are offered", async () => {
    render(<ProfileChart selection={399} name="Earth" eph={eph} units="au" spacecraft={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Chart speed and distance" }));
    await screen.findByRole("img", { name: "Earth: distance from the Sun" });
    expect(screen.getByRole("combobox", { name: "Chart span" })).toHaveProperty("value", "10y");
    expect(screen.getByRole("list", { name: "Chart summary" }).textContent).not.toContain("From Earth");
  });
});
