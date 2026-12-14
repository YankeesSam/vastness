import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AU_KM } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { EARTH_TURNING, NO_FRAME } from "../../core/pathframe";
import { viewStore } from "../store/view";
import { CompanionFrameOffer, FramePlace, framePlace, placeLength } from "./FramePlace";

// T-227 (VN-INF-017): a made-up system at t = 0: Earth 1 AU along +x moving +y (so the turning axes are the
// ecliptic's), a craft 1.5 million km beyond Earth, 200,000 km behind it and 300,000 km south.

const eph = {
  has: () => true,
  coverage: () => null,
  state(id: number, _t: number, out: Float64Array, o = 0) {
    out.fill(0, o, o + 6);
    if (id === 399 || id === -170) {
      out[o] = AU_KM;
      out[o + 4] = 29.8;
    }
    if (id === -170) {
      out[o] = AU_KM + 1.5e6;
      out[o + 1] = -2e5;
      out[o + 2] = -3e5;
    }
    return "ok";
  },
} as unknown as Ephemeris;

afterEach(() => {
  cleanup();
  act(() => viewStore.getState().setPathFrame(NO_FRAME));
});

describe("place in the frame (VN-INF-017)", () => {
  it("VN-INF-017: km below 0.1 AU, AU beyond", () => {
    expect(placeLength(-1_512_345.4)).toBe("1,512,345 km");
    expect(placeLength(0.5 * AU_KM)).toBe("0.500 AU");
  });

  it("VN-INF-017: the frame coordinates relative to the centre", () => {
    const p = framePlace(eph, -170, 0, { centre: 399, rotating: true })!;
    expect([...p].map(Math.round)).toEqual([1_500_000, -200_000, -300_000]);
  });

  it("VN-INF-017: distance only without turning; turning, beyond, behind and south; nothing for the centre itself", () => {
    act(() => viewStore.getState().setPathFrame({ centre: 399, rotating: false }));
    const { rerender, container } = render(<FramePlace selection={-170} eph={eph} />);
    const region = screen.getByRole("region", { name: "Seen from Earth" });
    expect(region.textContent).toContain("1,542,725 km from Earth.");
    expect(region.dataset.frameXyz).toBeUndefined();
    act(() => viewStore.getState().setPathFrame({ centre: 399, rotating: true }));
    expect(region.textContent).toContain(
      "1,500,000 km beyond it on the line from the Sun, 200,000 km behind it along its orbit and 300,000 km south of its orbital plane",
    );
    expect(region.dataset.frameXyz).toBe("1500000,-200000,-300000");
    rerender(<FramePlace selection={399} eph={eph} />);
    expect(container.textContent).toBe("");
  });

  it("VN-CAT-013: a companion of Earth offers the frame turning with Earth; the offer goes once it is on", () => {
    render(<CompanionFrameOffer selection={20469219} />);
    const button = screen.getByRole("button", { name: "Show its path from Earth, turning with Earth" });
    act(() => button.click());
    expect(viewStore.getState().pathFrame).toEqual(EARTH_TURNING);
    expect(screen.queryByRole("button", { name: /turning with Earth/ })).toBeNull();
    cleanup();
    // not offered for others (Mars)
    act(() => viewStore.getState().setPathFrame(NO_FRAME));
    render(<CompanionFrameOffer selection={499} />);
    expect(screen.queryByRole("button", { name: /turning with Earth/ })).toBeNull();
  });
});
