import { describe, expect, it } from "vitest";
import { arrowTo, calibrationOffset, deviceLook, wrap180 } from "./orient";
import { projector } from "./skyview";

describe("phone orientation (T-251)", () => {
  it("VN-UI-007: an upright phone's back camera looks at the horizon in the direction of its compass heading", () => {
    // W3C DeviceOrientation: alpha counter-clockwise from north, so heading = 360 - alpha
    const n = deviceLook({ alpha: 0, beta: 90, gamma: 0 }, 0);
    expect(n.az).toBeCloseTo(0, 9);
    expect(n.alt).toBeCloseTo(0, 9);
    const w = deviceLook({ alpha: 90, beta: 90, gamma: 0 }, 0);
    expect(w.az).toBeCloseTo(270, 9);
    const e = deviceLook({ alpha: 270, beta: 90, gamma: 0 }, 0);
    expect(e.az).toBeCloseTo(90, 9);
  });

  it("VN-UI-007: tilting the top away raises the view; flat on a table looks straight down", () => {
    expect(deviceLook({ alpha: 0, beta: 135, gamma: 0 }, 0).alt).toBeCloseTo(45, 9);
    expect(deviceLook({ alpha: 0, beta: 0, gamma: 0 }, 0).alt).toBeCloseTo(-90, 9);
  });

  it("VN-UI-007: the declination and the calibration offset turn the magnetic heading to true", () => {
    // facing magnetic north where the declination is 10 deg east: true azimuth 10
    expect(deviceLook({ alpha: 0, beta: 90, gamma: 0 }, 10).az).toBeCloseTo(10, 9);
    expect(deviceLook({ alpha: 0, beta: 90, gamma: 0 }, -15).az).toBeCloseTo(345, 9);
  });

  it("VN-UI-007: calibrating on the Sun gives the shortest turn from the reading to the Sun", () => {
    expect(calibrationOffset(350, 5)).toBeCloseTo(15, 12);
    expect(calibrationOffset(5, 350)).toBeCloseTo(-15, 12);
    expect(wrap180(540)).toBe(180);
    expect(wrap180(-190)).toBe(170);
  });

  it("VN-UI-007: no arrow when the object is on screen; an arrow at the edge pointing its way when off", () => {
    const look = { az: 180, alt: 20, fov: 60 };
    const w = 400;
    const h = 800;
    expect(arrowTo(look, { alt: 25, az: 185 }, w, h)).toBeNull();
    // due east of a southward look: off to the left
    const left = arrowTo(look, { alt: 20, az: 90 }, w, h)!;
    expect(left.x).toBeLessThan(w / 2);
    expect(Math.cos(left.angle)).toBeLessThan(-0.9); // pointing left (a little down: the view is tilted up)
    expect(left.x).toBeGreaterThanOrEqual(0);
    // straight overhead: up
    const up = arrowTo(look, { alt: 89, az: 180 }, w, h)!;
    expect(Math.abs(Math.sin(up.angle) + 1)).toBeLessThan(1e-6); // screen y down, so up is -90 deg
    expect(up.y).toBeGreaterThanOrEqual(0);
    expect(up.y).toBeLessThan(h / 2);
    // behind the viewer still gets an arrow, and the turn is named
    const behind = arrowTo(look, { alt: 20, az: 10 }, w, h)!;
    // the great-circle angle between (20, 180) and (20, 10): cos = sin^2 20 + cos^2 20 cos 170
    const d = Math.PI / 180;
    const sep = Math.acos(Math.sin(20 * d) ** 2 + Math.cos(20 * d) ** 2 * Math.cos(170 * d)) / d;
    expect(behind.turnDeg).toBeCloseTo(sep, 6);
    // consistent with the projector for a point just off the right edge
    const p = projector(look, w, h);
    const o = [0, 0];
    expect(p.project(20, 240, o)).toBe(true);
    expect(o[0]).toBeGreaterThan(w);
    expect(Math.cos(arrowTo(look, { alt: 20, az: 240 }, w, h)!.angle)).toBeGreaterThan(0.95);
  });
});
