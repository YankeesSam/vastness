import { describe, expect, it } from "vitest";
import { NO_INSETS, viewShift } from "./offset";

describe("view shift (T-151, D-025)", () => {
  it("VN-UI-001: no panels, no shift", () => {
    expect(viewShift(NO_INSETS, 1280, 800)).toEqual({ x: 0, y: 0 });
  });

  it("VN-UI-001: the D-025 case: an 18rem side panel (278 px) at 1280x800 puts the centre at x=779", () => {
    const s = viewShift({ left: 278, right: 0, top: 0, bottom: 0 }, 1280, 800);
    expect(640 + s.x).toBe(779);
  });

  it("VN-UI-001: side panel, inspector, top bar and time bar: the centre of the free rectangle", () => {
    const ins = { left: 278, right: 352, top: 42, bottom: 58 };
    const s = viewShift(ins, 1280, 800);
    expect(640 + s.x).toBe((278 + (1280 - 352)) / 2);
    expect(400 + s.y).toBe((42 + (800 - 58)) / 2);
  });

  it("VN-PRF-005: a phone sheet from the bottom moves the centre up", () => {
    const s = viewShift({ left: 0, right: 0, top: 48, bottom: 464 }, 390, 844);
    expect(s.x).toBe(0);
    expect(422 + s.y).toBe((48 + 844 - 464) / 2);
  });

  it("VN-UI-001: insets out of range are clamped; panels that cover everything give no shift", () => {
    expect(viewShift({ left: -10, right: 0, top: 0, bottom: 0 }, 100, 100)).toEqual({ x: 0, y: 0 });
    expect(viewShift({ left: 80, right: 80, top: 0, bottom: 0 }, 100, 100)).toEqual({ x: 0, y: 0 });
  });
});
