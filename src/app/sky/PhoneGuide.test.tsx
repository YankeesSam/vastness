import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Look } from "../../core/sky/skyview";
import { declinationDeg } from "../../core/sky/wmm";
import { PhoneGuide, type GuideTarget } from "./PhoneGuide";

// T-251 (VN-UI-007): the phone guide with a mocked DeviceOrientation sensor.

const W = window as unknown as Record<string, unknown>;
const BOSTON = { body: 399, lat: 42.36, lon: -71.06, height: 0 };
const TARGETS: GuideTarget[] = [
  { id: 10, name: "Sun", alt: 30, az: 200 },
  { id: 499, name: "Mars", alt: 40, az: 90 },
  { id: 599, name: "Jupiter", alt: -10, az: 300 },
];

function Harness({ onLook }: { onLook?: (l: { az: number; alt: number }) => void }) {
  const [look, setLook] = useState<Look>({ az: 180, alt: 25, fov: 60 });
  return (
    <>
      <output data-testid="look">{`${look.az.toFixed(2)},${look.alt.toFixed(2)}`}</output>
      <PhoneGuide
        observer={BOSTON}
        look={look}
        targets={TARGETS}
        size={{ w: 400, h: 800 }}
        onLook={(l) => {
          onLook?.(l);
          setLook((p) => ({ ...p, ...l }));
        }}
      />
    </>
  );
}

const orient = (alpha: number, beta: number, gamma: number, extra: Record<string, unknown> = {}) =>
  act(() => {
    const e = new Event("deviceorientation");
    Object.assign(e, { alpha, beta, gamma, absolute: true, ...extra });
    window.dispatchEvent(e);
  });
const lookNow = () => screen.getByTestId("look").textContent!.split(",").map(Number) as [number, number];

describe("PhoneGuide", () => {
  beforeEach(() => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  });
  afterEach(() => {
    cleanup();
    delete W.DeviceOrientationEvent;
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
  });

  it("VN-UI-007: on the LAN's plain http address it says the guide needs HTTPS", () => {
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
    W.DeviceOrientationEvent = class {};
    render(<Harness />);
    expect(screen.getByRole("note").textContent).toMatch(/HTTPS/);
    expect(screen.queryByRole("button", { name: "Follow my phone" })).toBeNull();
  });

  it("VN-UI-007: asks permission from the tap, then follows the phone with the WMM declination applied", async () => {
    const requestPermission = vi.fn(async () => "granted" as const);
    W.DeviceOrientationEvent = Object.assign(class {}, { requestPermission });
    render(<Harness />);
    orient(0, 90, 0); // ignored before the tap
    expect(lookNow()).toEqual([180, 25]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Follow my phone" }));
    });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    // the phone upright, its back to magnetic north: the view looks at true azimuth = declination
    orient(0, 90, 0);
    const d = declinationDeg(BOSTON.lat, BOSTON.lon, 0, 1970 + Date.now() / (365.2425 * 86_400_000));
    expect(d).toBeLessThan(-10); // Boston's declination is about 14 deg W
    const [az, alt] = lookNow();
    expect(az).toBeCloseTo((d + 360) % 360, 1);
    expect(alt).toBeCloseTo(0, 1);
    expect(screen.getByText(/Declination 1\d\.\d° W/)).toBeTruthy();
  });

  it("VN-UI-007: a refused permission is said, with a way to try again", async () => {
    W.DeviceOrientationEvent = Object.assign(class {}, { requestPermission: async () => "denied" as const });
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Follow my phone" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/refused/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("button", { name: "Follow my phone" })).toBeTruthy();
  });

  it("VN-UI-007: calibrating on the Sun makes the current reading the Sun's azimuth", async () => {
    W.DeviceOrientationEvent = class {};
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Follow my phone" }));
    });
    orient(10, 120, 0); // pointed roughly at the Sun, with a compass error
    fireEvent.click(screen.getByRole("button", { name: "Point at the Sun and tap to calibrate" }));
    orient(10, 120.5, 0); // the next reading, from the same direction
    expect(lookNow()[0]).toBeCloseTo(200, 1);
    expect(screen.getByText(/calibrated/)).toBeTruthy();
    // iOS: the heading comes in webkitCompassHeading (clockwise), alpha is arbitrary
    orient(123, 90, 0, { webkitCompassHeading: 0 });
    const d = declinationDeg(BOSTON.lat, BOSTON.lon, 0, 1970 + Date.now() / (365.2425 * 86_400_000));
    expect(lookNow()[1]).toBeCloseTo(0, 1);
    expect(screen.getByRole("button", { name: "Clear calibration" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear calibration" }));
    orient(123, 90.5, 0, { webkitCompassHeading: 0 });
    expect(lookNow()[0]).toBeCloseTo((d + 360) % 360, 0);
  });

  it("VN-UI-007: an arrow at the screen's edge leads to an object off the screen", async () => {
    W.DeviceOrientationEvent = class {};
    const { container } = render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Follow my phone" }));
    });
    fireEvent.change(screen.getByRole("combobox", { name: /Guide me to/ }), { target: { value: "499" } });
    // looking south while Mars is in the east: an arrow on the left
    const arrow = container.querySelector<HTMLElement>("[data-guide-arrow='499']")!;
    expect(arrow).toBeTruthy();
    expect(parseFloat(arrow.style.left)).toBeLessThan(200);
    expect(arrow.textContent).toMatch(/Mars: turn \d+°/);
    // Jupiter is offered though below the horizon
    expect(screen.getByRole("option", { name: "Jupiter (below the horizon)" })).toBeTruthy();
  });
});
