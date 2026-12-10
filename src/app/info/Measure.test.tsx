import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { Measure } from "./Measure";

const AU = 149_597_870.7;

/** Earth at 1 AU on x, Mars at 1.5 AU on y, Jupiter at 5 AU on x; the Sun at the origin. */
function fakeEphemeris(): Ephemeris {
  const states: Record<number, number[]> = {
    10: [0, 0, 0, 0, 0, 0],
    399: [AU, 0, 0, 0, 30, 0],
    499: [0, 1.5 * AU, 0, -24, 0, 0],
    599: [5 * AU, 0, 0, 0, 13, 0],
  };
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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Measure", () => {
  it("VN-INF-009: measures to Earth by default, and to any other object chosen", () => {
    render(<Measure selection={499} eph={fakeEphemeris()} units="au" />);
    const section = screen.getByRole("region", { name: "Measure" });
    const select = screen.getByRole("combobox", { name: "Measure to" }) as HTMLSelectElement;
    expect(select.value).toBe("399");
    // only objects with a position are offered, and not the selection itself
    const offered = [...select.options].map((o) => o.value).filter((v) => v !== "");
    expect(offered).toContain("599");
    expect(offered).not.toContain("499");
    expect(offered).not.toContain("-61"); // Juno: no ephemeris in this fake
    const dl = screen.getByLabelText("Measured");
    expect(dl.textContent).toContain(`${Math.hypot(1, 1.5).toPrecision(6)} AU`);
    fireEvent.change(select, { target: { value: "599" } });
    expect(dl.textContent).toContain(`${Math.hypot(5, 1.5).toPrecision(6)} AU`);
    expect(dl.textContent).toContain("43 m 25 s"); // sqrt(27.25) AU x 499.005 s = 2604.9 s
    expect(section.textContent).toContain("Mars to Jupiter");
  });

  it("VN-INF-009: Earth measures to the Sun by default", () => {
    render(<Measure selection={399} eph={fakeEphemeris()} units="km" />);
    expect((screen.getByRole("combobox", { name: "Measure to" }) as HTMLSelectElement).value).toBe("10");
    expect(screen.getByLabelText("Measured").textContent).toContain("149,597,871 km");
  });

  it("VN-INF-010: travel times over the measured distance", () => {
    render(<Measure selection={499} eph={fakeEphemeris()} units="km" />);
    const list = screen.getByRole("list", { name: "Travel time" });
    const items = [...list.querySelectorAll("li")].map((li) => li.textContent);
    expect(items).toHaveLength(6);
    // sqrt(3.25) AU = 269,691,397 km: on foot 6,153.1 years, Voyager 1 at 17 km/s 183.6 days, light 15 min 0 s
    expect(items[5]).toContain("Light");
    expect(items[5]).toContain("15 min 0 s");
    expect(items[3]).toContain("Voyager 1");
    expect(items[3]).toContain("183 days");
    expect(items[0]).toContain("On foot");
    expect(items[0]).toContain("6,153 years");
    expect(screen.getByRole("region", { name: "Measure" }).textContent).toMatch(/straight line/);
  });

  it("VN-INF-004: follows the time shown on the 250 ms timer", async () => {
    vi.useFakeTimers();
    const eph = fakeEphemeris();
    const spy = vi.spyOn(eph, "state");
    render(<Measure selection={499} eph={eph} units="km" />);
    const before = spy.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(spy.mock.calls.length - before).toBe(8); // two states, four times
  });
});
