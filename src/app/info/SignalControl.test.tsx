import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { viewStore } from "../store/view";
import { SignalControl } from "./SignalControl";

const AU = 149_597_870.7;

/** Earth at the origin, the spacecraft still at 1 AU: 499 s each way. */
const eph = {
  state(id: number, _t: number, out: Float64Array) {
    out.fill(0);
    if (id === -31) out[0] = AU;
    else if (id !== 399) return "outside";
    return "ok";
  },
} as unknown as Ephemeris;

afterEach(() => {
  cleanup();
  viewStore.getState().sendCommand(null);
  viewStore.getState().setRate(1);
});

describe("command light-time control", () => {
  it("VN-EXT-004: sends a command at the simulation time and follows it out and back", () => {
    viewStore.getState().setTime(1000);
    render(<SignalControl craft={-31} name="Voyager 1" eph={eph} />);
    const region = screen.getByRole("region", { name: "Command and reply" });
    expect(region.textContent).toContain("Send a command");
    fireEvent.click(screen.getByRole("button", { name: "Send a command" }));
    expect(viewStore.getState().command).toEqual({ craft: -31, sent: 1000 });
    expect(region.textContent).toContain("Command on its way: reaches Voyager 1 in 8 m 19 s.");
    act(() => viewStore.getState().setTime(1000 + 600));
    expect(region.textContent).toContain("Reply on its way: reaches Earth in 6 m 38 s.");
    act(() => viewStore.getState().setTime(1000 + 1000));
    expect(region.textContent).toContain("Reply received after 16 m 38 s: 8 m 19 s out and 8 m 19 s back.");
    act(() => viewStore.getState().setTime(900));
    expect(region.textContent).toContain("Time is before the command was sent.");
  });

  it("VN-EXT-004: at true speed or scaled so each leg takes 10 s", () => {
    viewStore.getState().setTime(0);
    render(<SignalControl craft={-31} name="Voyager 1" eph={eph} />);
    fireEvent.click(screen.getByRole("button", { name: "Send a command" }));
    fireEvent.click(screen.getByRole("button", { name: "Each leg in 10 s" }));
    expect(viewStore.getState().rate).toBeCloseTo(49.9004784, 6);
    expect(viewStore.getState().paused).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "True speed" }));
    expect(viewStore.getState().rate).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(viewStore.getState().command).toBeNull();
  });

  it("VN-EXT-004: a command to another spacecraft is not shown, and no position says why", () => {
    viewStore.getState().setTime(0);
    viewStore.getState().sendCommand(-32);
    render(<SignalControl craft={-31} name="Voyager 1" eph={eph} />);
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    act(() => viewStore.getState().sendCommand(-99));
    render(<SignalControl craft={-99} name="Nowhere" eph={eph} />);
    expect(screen.getByText(/No exact position for Nowhere/)).toBeTruthy();
  });
});
