import { describe, expect, it } from "vitest";
import { SHOWERS } from "../../core/meteors";
import { showerLabel } from "./MeteorStreams";

describe("meteor stream labels", () => {
  it("VN-SCN-021: each label gives the IMO peak date and radiant", () => {
    expect(SHOWERS.map(showerLabel)).toEqual([
      "η-Aquariids · peak May 6 · radiant RA 338°, Dec -1°",
      "Perseids · peak Aug 13 · radiant RA 48°, Dec +58°",
      "Orionids · peak Oct 21 · radiant RA 95°, Dec +16°",
      "Geminids · peak Dec 14 · radiant RA 112°, Dec +33°",
    ]);
  });
});
