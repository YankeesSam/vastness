import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { InsituFile } from "../../core/insitu/types";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { InsituPanel, INSITU_CRAFT } from "./InsituPanel";

const file: InsituFile = {
  craft: -31,
  dataset: "VOYAGER1_COHO1HR_MERGED_MAG_PLASMA",
  credit: "In-situ measurements from NASA CDAWeb",
  source: "https://cdaweb.gsfc.nasa.gov/hapi/data?id=VOYAGER1_COHO1HR_MERGED_MAG_PLASMA",
  retrieved: "2026-12-02",
  start: "2012-08-20T00:00:00Z",
  stepS: 86_400,
  windowDays: 5,
  series: [
    {
      key: "ABS_B",
      label: "Magnetic field strength",
      units: "nT",
      log: false,
      values: [0.347, 0.3, 0.25, 0.3, 0.3, 0.42, 0.43, 0.43, 0.43, 0.43, 0.44, 0.432],
    },
    {
      key: "V",
      label: "Solar wind speed",
      units: "km/s",
      log: false,
      values: [null, null, null, null, null, null, null, null, null, null, null, null],
    },
  ],
  events: [{ date: "2012-08-25", text: "Heliopause: Voyager 1 enters interstellar space" }],
};

afterEach(cleanup);

describe("in-situ panel", () => {
  it("VN-EXT-013: Voyager 1 and 2, Parker, Pioneer 10 and 11, Cassini, New Horizons, Galileo, Juno and Rosetta have measurements", () => {
    // T-115 Pioneer -23 -24, T-116 Cassini -82 and New Horizons -98, T-117 Galileo -77 (PDS PPI), T-133 Juno -61 and
    // Rosetta -226 (CDPP AMDA)
    expect([...INSITU_CRAFT.keys()].sort((a, b) => a - b)).toEqual([-226, -98, -96, -82, -77, -61, -32, -31, -24, -23]);
  });

  it("VN-EXT-013: each series plotted around the time shown, with its value then and the events in view", () => {
    viewStore.getState().setTime(parseUtc("2012-08-26T12:00:00"));
    render(<InsituPanel craft={-31} file={file} />);
    const region = screen.getByRole("region", { name: "Measured on board" });
    expect(region.textContent).toContain("Magnetic field strength");
    expect(region.textContent).toContain("0.43 nT, daily mean of 2012-08-26");
    expect(screen.getByRole("img", { name: /Magnetic field strength from 2012-08-21 to 2012-08-31/ })).toBeTruthy();
    // a series with nothing in view says so rather than plotting an empty box
    expect(region.textContent).toContain("Solar wind speed: no measurements in view");
    expect(region.textContent).toContain("2012-08-25: Heliopause: Voyager 1 enters interstellar space");
    expect(region.textContent).toContain("NASA CDAWeb");
  });

  it("VN-EXT-013: hovering the plot reads the value under the pointer", () => {
    viewStore.getState().setTime(parseUtc("2012-08-26T12:00:00"));
    render(<InsituPanel craft={-31} file={file} />);
    const plot = screen.getByRole("img", { name: /Magnetic field strength/ });
    // jsdom has no layout: the handler reads the fraction from offsetX over the plot's own width attribute
    fireEvent.pointerMove(plot, { clientX: 0 });
    expect(screen.getByRole("region", { name: "Measured on board" }).textContent).toMatch(
      /0\.3 nT, daily mean of 2012-08-21/,
    );
  });

  it("VN-EXT-013: outside the measurements it gives their span", () => {
    viewStore.getState().setTime(parseUtc("2026-01-01T00:00:00"));
    render(<InsituPanel craft={-31} file={file} />);
    expect(screen.getByRole("region", { name: "Measured on board" }).textContent).toContain(
      "Measurements cover 2012-08-20 to 2012-08-31.",
    );
  });
});
