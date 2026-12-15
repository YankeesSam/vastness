import { describe, expect, it } from "vitest";
import { altAzGrid, clampLook, compass, projector } from "./skyview";

// T-249 (VN-SCN-016): the ground view's stereographic projection.

describe("sky view projection", () => {
  it("VN-SCN-016: the look direction is the centre; looking north, east is to the right", () => {
    const p = projector({ az: 0, alt: 0, fov: 90 }, 800, 600);
    const o = [0, 0];
    expect(p.project(0, 0, o)).toBe(true);
    expect(o[0]).toBeCloseTo(400, 9);
    expect(o[1]).toBeCloseTo(300, 9);
    // looking north, east (az 90) is to the right and the zenith up
    p.project(0, 30, o);
    expect(o[0]).toBeGreaterThan(400);
    p.project(30, 0, o);
    expect(o[1]).toBeLessThan(300);
    // the field's edge (45 deg off) sits at the canvas's edge
    p.project(0, 45, o);
    expect(o[0]).toBeCloseTo(800, 6);
    // behind the viewer is not drawn
    expect(p.project(0, 180, o)).toBe(false);
  });

  it("looking south, west (az 270) is to the right", () => {
    const p = projector({ az: 180, alt: 20, fov: 120 }, 800, 600);
    const o = [0, 0];
    p.project(20, 250, o);
    expect(o[0]).toBeGreaterThan(400);
  });

  it("clamps and wraps the look; names compass points", () => {
    expect(clampLook({ az: -90, alt: 120, fov: 400 })).toEqual({ az: 270, alt: 90, fov: 180 });
    expect(compass(180)).toBe("S");
    expect(compass(202)).toBe("SSW");
    expect(compass(359)).toBe("N");
    expect(altAzGrid(15, 30).lines).toHaveLength(5 + 12);
  });
});
