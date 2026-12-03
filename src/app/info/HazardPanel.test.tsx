import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { HazardFile } from "../../core/neo/types";
import { formatOdds, HazardPanel } from "./HazardPanel";

const file: HazardFile = {
  source: "https://ssd-api.jpl.nasa.gov/sentry.api; https://ssd-api.jpl.nasa.gov/scout.api; fireball.api",
  credit: "Impact risk: NASA/JPL CNEOS Sentry; new objects: CNEOS Scout; fireballs: CNEOS",
  retrieved: "2026-12-03",
  sentry: {
    total: 2265,
    kept: 1,
    objects: [
      { des: "29075", fullname: "29075 (1950 DA)", h: 17.94, diameter_km: 1.3, ip: 3.401e-4, ps_cum: -0.98,
        ps_max: -0.98, ts_max: null, n_imp: 1, range: "2880-2880", last_obs: "2026-11-05", v_inf_km_s: 14.1 },
    ],
  }, // prettier-ignore
  scout: {
    objects: [
      { name: "6M14621", neo_score: 100, pha_score: 0, geocentric_score: 0, ieo_score: 0, rating: 0, ca_dist_ld: 7.7,
        v_inf_km_s: 7.6, moid_au: 0.02, h: 25.7, vmag: 19.3, n_obs: 50, arc_h: 41.94, unc_arcmin: 0.01,
        unc_p1_arcmin: 0.04, last_run: "2026-12-03 21:48", orbit: null },
    ],
  }, // prettier-ignore
  fireballs: {
    total: 3,
    unlocated: 1,
    events: [
      { date: "2026-10-04T03:14:45Z", energy_j: 5.4e10, impact_kt: 0.18, lat: -41.8, lon: -173.1, alt_km: 26.9, vel_km_s: 13.8 },
      { date: "2013-02-15T03:20:33Z", energy_j: 3.75e13, impact_kt: 440, lat: 54.8, lon: 61.1, alt_km: 23.3, vel_km_s: 18.6 },
    ],
  }, // prettier-ignore
};

afterEach(cleanup);

describe("impact hazard panel (T-121)", () => {
  it("VN-EXT-019: impact probability as odds to 2 figures", () => {
    expect(formatOdds(3.401e-4)).toBe("1 in 2,900");
    expect(formatOdds(0.7)).toBe("1 in under 2");
    expect(formatOdds(0)).toBe("none listed");
  });

  it("VN-EXT-019: lists Sentry and Scout objects, the fireballs and the credit", () => {
    render(<HazardPanel file={file} />);
    expect(screen.getByText(/29075 \(1950 DA\): Palermo -0\.98, impact 1 in 2,900/)).toBeTruthy();
    expect(screen.getByText(/6M14621: NEO 100%, PHA 0%/)).toBeTruthy();
    expect(screen.getByText(/reported by US Government sensors since/).textContent).toMatch(
      /since 2013.*\(1 more have no location\).*440 kt on 2013-02-15 at 54\.8° N, 61\.1° E/s,
    );
    expect(screen.getByText(/CNEOS Sentry/).textContent).toMatch(/fetched 2026-12-03/);
  });
});
