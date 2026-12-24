import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AU_KM } from "../../core/constants";
import { ScaleBar } from "./ScaleBar";

afterEach(() => cleanup());

describe("scale bar", () => {
  it("VN-SCL-004: the width of the view in km, AU and light-time, with the reference marks", () => {
    render(<ScaleBar readout={{ widthKm: AU_KM, rideFov: null, voyager1Km: 170 * AU_KM }} />);
    const fig = screen.getByRole("figure", { name: "Scale" });
    expect(fig.textContent).toContain("150 million km · 1 AU · 8.32 light-minutes");
    for (const name of ["Earth–Moon", "Earth–Sun", "Sun–Neptune", "Sun–Proxima", "Gaia BH1", "Voyager 1"])
      expect(screen.getByTitle(name)).toBeTruthy();
    expect(screen.getByTitle("Voyager 1").hidden).toBe(false);
  });

  it("VN-SCL-004: without Voyager 1's position its mark is hidden", () => {
    render(<ScaleBar readout={{ widthKm: 1e6, rideFov: null, voyager1Km: null }} />);
    expect(screen.getByTitle("Voyager 1").hidden).toBe(true);
  });

  it("VN-SCL-004, VN-CAM-007 (D-044): riding along, the field of view and no pointer in place of a width", () => {
    render(<ScaleBar readout={{ widthKm: 2.14e7, rideFov: { h: 9.52, v: 5.96 }, voyager1Km: null }} />);
    const fig = screen.getByRole("figure", { name: "Scale" });
    expect(fig.querySelector("figcaption")!.textContent).toBe("Field of view 9.5° × 6°");
    expect(fig.querySelector<HTMLElement>("[aria-hidden]")!.hidden).toBe(true);
  });
});
