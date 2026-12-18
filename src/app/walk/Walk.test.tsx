import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AU_KM } from "../../core/constants";
import { Walk, type WalkGeolocation } from "./Walk";

// T-253 (VN-UI-009): the walk dialog over fixed planet distances and a mocked geolocation.

const AU: Record<number, number> = { 199: 0.39, 299: 0.72, 399: 1, 499: 1.5, 599: 5.2, 699: 9.5, 799: 19.2, 899: 30 };
const state = (id: number, _t: number, out: Float64Array) => {
  const a = AU[id];
  if (a === undefined) return false;
  out.set([a * AU_KM, 0, 0, 0, 0, 0]);
  return true;
};
const T = 851_000_000; // 2026-12-20

/** A geolocation that hands the test the success and error callbacks. */
function mockGeo() {
  let ok: PositionCallback | null = null;
  let fail: PositionErrorCallback | null = null;
  const geo: WalkGeolocation = {
    watchPosition: vi.fn((s: PositionCallback, e?: PositionErrorCallback | null) => {
      ok = s;
      fail = e ?? null;
      return 7;
    }),
    clearWatch: vi.fn(),
  };
  const M = 1 / 111_195;
  const fix = (m: number, s: number) =>
    act(() =>
      ok!({
        coords: { latitude: 51.5 + m * M, longitude: 0, accuracy: 5 },
        timestamp: s * 1000,
      } as GeolocationPosition),
    );
  const deny = (code = 1) => act(() => fail!({ code, message: "", PERMISSION_DENIED: 1 } as GeolocationPositionError));
  return { geo, fix, deny };
}

afterEach(cleanup);

describe("solar-system walk", () => {
  it("VN-UI-009: the scale picker puts Neptune at the chosen distance and the planets on the same scale", () => {
    render(<Walk onClose={() => {}} state={state} t={T} geolocation={null} speak={null} />);
    const table = screen.getByRole("table", { name: "Planets along the walk" });
    const neptune = within(table).getByRole("row", { name: /Neptune/ });
    expect(neptune.textContent).toMatch(/30\.0 AU.*5\.00 km/);
    // Earth at a thirtieth of 5 km
    expect(within(table).getByRole("row", { name: /Earth/ }).textContent).toMatch(/1\.00 AU.*167 m/);
    fireEvent.change(screen.getByRole("combobox", { name: /Neptune at/ }), { target: { value: "1" } });
    expect(within(table).getByRole("row", { name: /Neptune/ }).textContent).toMatch(/1\.00 km/);
    expect(within(table).getByRole("row", { name: /Earth/ }).textContent).toMatch(/33 m/);
    expect(screen.getByText(/not stored or sent/)).toBeTruthy();
  });

  it("VN-UI-009: walking with GPS adds up the distance and announces each planet passed, once", () => {
    const { geo, fix, deny } = mockGeo();
    const speak = vi.fn();
    render(<Walk onClose={() => {}} state={state} t={T} geolocation={geo} speak={speak} />);
    fireEvent.change(screen.getByRole("combobox", { name: /Neptune at/ }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Start walking" }));
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("combobox", { name: /Neptune at/ })).toHaveProperty("disabled", true);
    // Mercury at 13 m, Venus 24 m, Earth 33 m, Mars 50 m on a 1 km walk
    fix(0, 0);
    // a fix lost for a moment (POSITION_UNAVAILABLE) is said, and the walk goes on
    deny(2);
    expect(screen.getByRole("alert").textContent).toMatch(/not available just now/);
    expect(geo.clearWatch).not.toHaveBeenCalled();
    fix(20, 15);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/Walked 20 m/)).toBeTruthy();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0]![0]).toMatch(/^You have reached Mercury: 0\.390 AU/);
    fix(40, 30);
    expect(speak.mock.calls.map((c) => (c[0] as string).split(":")[0])).toEqual([
      "You have reached Mercury",
      "You have reached Venus",
      "You have reached Earth",
    ]);
    expect(screen.getByRole("status").textContent).toMatch(/reached Earth/);
    const table = screen.getByRole("table", { name: "Planets along the walk" });
    expect(within(table).getByRole("row", { name: /Earth/ }).getAttribute("data-passed")).toBe("1");
    expect(within(table).getByRole("row", { name: /Mars/ }).getAttribute("data-passed")).toBe("0");
    fix(41, 31); // jitter: nothing more said
    expect(speak).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(geo.clearWatch).toHaveBeenCalledWith(7);
  });

  it("VN-UI-009: says so when location is refused or missing", () => {
    const { geo, deny } = mockGeo();
    const { unmount } = render(<Walk onClose={() => {}} state={state} t={T} geolocation={geo} speak={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Start walking" }));
    deny();
    expect(screen.getByRole("alert").textContent).toMatch(/Location was refused/);
    expect(screen.getByRole("button", { name: "Start walking" })).toBeTruthy();
    unmount();
    render(<Walk onClose={() => {}} state={state} t={T} geolocation={null} speak={null} />);
    expect(screen.getByRole("button", { name: "Start walking" })).toHaveProperty("disabled", true);
    expect(screen.getByText(/cannot give its location/)).toBeTruthy();
  });

  it("VN-UI-009: closing stops the GPS watch", () => {
    const { geo } = mockGeo();
    const onClose = vi.fn();
    const { unmount } = render(<Walk onClose={onClose} state={state} t={T} geolocation={geo} speak={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Start walking" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    unmount();
    expect(geo.clearWatch).toHaveBeenCalledWith(7);
  });
});
