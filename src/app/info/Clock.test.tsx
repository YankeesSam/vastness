import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AU_KM, BODIES } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { viewStore } from "../store/view";
import { Clock, gainText, rateText } from "./Clock";

const DAY = 86_400;
/** Sun, Earth and craft -99 at rest in a circle at 10 AU, stored from 100 days before J2000. */
const eph = {
  has: () => true,
  coverage: () => ({ start: -100 * DAY, end: 1e9 }),
  load: () => Promise.resolve(),
  state(id: number, _t: number, out: Float64Array, o = 0) {
    const r = id === 10 ? 0 : id === 399 ? AU_KM : id === -99 ? 10 * AU_KM : null;
    if (r === null) return "outside";
    const v = r === 0 ? 0 : Math.sqrt(BODIES[10].gmKm3S2 / r);
    out.set([r, 0, 0, 0, v, 0], o);
    return "ok";
  },
} as unknown as Ephemeris;

afterEach(cleanup);

describe("Clock", () => {
  it("VN-INF-024: the rate now, and on request what the clock gained since its track began", async () => {
    viewStore.getState().setTime(0);
    render(<Clock craft={-99} name="Probe" eph={eph} />);
    const region = screen.getByRole("region", { name: "Clock" });
    // 1.5 GM/c^2 (1/AU - 1/10 AU) + L_G = 1.402e-8: 1.21 ms a day
    expect(region.textContent).toContain("gains 1.21 milliseconds a day");
    fireEvent.click(screen.getByRole("button", { name: "Add it up since launch" }));
    expect((await screen.findByTestId("clock-total")).textContent).toBe(
      "Ahead of Earth's clocks by 121 milliseconds at 2000-01-01, counted from 1999-09-23, where its stored track begins.",
    );
  });

  it("nothing where the craft has no position", () => {
    const none = { ...eph, state: () => "outside" } as unknown as Ephemeris;
    const { container } = render(<Clock craft={-99} name="Probe" eph={none} />);
    expect(container.textContent).toBe("");
  });

  it("words for gains and losses in fitting units", () => {
    expect(rateText(-4.03e-7)).toBe("loses 34.8 milliseconds a day");
    expect(rateText(7e-10)).toBe("gains 60.5 microseconds a day");
    expect(gainText(20.8154)).toBe("Ahead of Earth's clocks by 20.8 seconds");
    expect(gainText(-5.0277)).toBe("Behind Earth's clocks by 5.03 seconds");
  });
});
