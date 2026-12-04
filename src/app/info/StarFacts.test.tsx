import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NEIGHBOURS, BLACK_HOLES } from "../../core/neighbours";
import { EXO_HOSTS } from "../../core/exoplanets";
import { InfoPanel } from "./InfoPanel";
import { StarFacts } from "./StarFacts";

afterEach(cleanup);

const by = (n: string) => [...NEIGHBOURS, ...BLACK_HOLES].find((s) => s.name === n)!;
const value = (label: string): string => {
  const dt = screen.getByText(label, { selector: "dt" });
  return (dt.nextElementSibling as HTMLElement).textContent ?? "";
};

describe("star facts (VN-EXT-032)", () => {
  it("VN-EXT-032: spectral type, distance, radius, temperature and luminosity with their sources", () => {
    render(<StarFacts star={by("Proxima Centauri")} />);
    expect(value("Spectral type")).toBe("M5.5Ve");
    expect(value("Distance from the Sun")).toMatch(/^4\.25 ly \(1\.30 pc\)From its parallax, 768\.0665 mas/);
    // 1.044 mas / (2 x 768.0665 mas) AU = 0.146 Rsun
    expect(value("Radius")).toMatch(/^0\.146 R☉ \(102,000 km\)/);
    expect(value("Radius")).toContain("1.044 ± 0.080 mas");
    expect(value("Effective temperature")).toMatch(/^2,883 K/);
    expect(value("Effective temperature")).toContain("median of 11");
    expect(value("Luminosity")).toMatch(/^0\.00133 L☉/);
    const links = within(screen.getByRole("list", { name: "Sources" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://simbad.cds.unistra.fr/simbad/sim-id?Ident=NAME%20Proxima%20Centauri",
      "https://ui.adsabs.harvard.edu/abs/2003A%26A...397L...5S",
    ]);
    for (const a of links) expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("VN-EXT-032: a star without a measured diameter says so, and has no luminosity", () => {
    render(<StarFacts star={by("Luhman 16")} />);
    expect(value("Radius")).toMatch(/no measured diameter/);
    expect(screen.queryByText("Luminosity", { selector: "dt" })).toBeNull();
  });

  it("VN-EXT-027: Gaia BH1 names its black hole", () => {
    render(<StarFacts star={by("Gaia BH1")} />);
    expect(value("Companion")).toMatch(/black hole of about 9\.6 solar masses/);
  });

  it("VN-EXT-032: the info panel shows a neighbour star's facts instead of solar-system read-outs", async () => {
    const p = by("Sirius");
    render(<InfoPanel selection={p.id} units="km" onUnits={() => {}} ephemeris={new Promise(() => {})} />);
    expect(await screen.findByRole("heading", { name: "Sirius" })).toBeTruthy();
    expect(screen.getByText("Star")).toBeTruthy();
    expect(value("Spectral type")).toBe("A0mA1Va");
    expect(screen.queryByText("Speed around the Sun")).toBeNull();
  });
});

describe("exoplanets in the star facts (VN-EXT-014)", () => {
  it("VN-EXT-014: a named neighbour with planets lists them with period, size or mass, year and method", () => {
    render(<StarFacts star={by("Proxima Centauri")} />);
    const list = screen.getByRole("list", { name: /Planets \(2\)/ });
    const items = within(list)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items[0]).toMatch(
      /^Proxima Cen d: 5\.12 days · at least 0\.26 Earth masses · Found \d{4} by radial velocity$/,
    );
    expect(items[1]).toMatch(
      /^Proxima Cen b: 11\.2 days · at least 1\.05 Earth masses · Found 2016 by radial velocity$/,
    );
    expect(screen.getByRole("link", { name: "Proxima Cen" }).getAttribute("href")).toBe(
      "https://exoplanetarchive.ipac.caltech.edu/overview/Proxima%20Cen",
    );
  });

  it("VN-EXT-014: a star-field host gives its distance and source from the archive", () => {
    render(<StarFacts star={EXO_HOSTS.find((s) => s.name === "51 Peg")!} />);
    expect(value("Distance from the Sun")).toMatch(/From the NASA Exoplanet Archive/);
    expect(value("Radius")).toMatch(/^Not given here/);
    const items = within(screen.getByRole("list", { name: /Planets \(1\)/ })).getAllByRole("listitem");
    expect(items[0]!.textContent).toMatch(
      /^51 Peg b: 4\.23 days · 0\.61 Jupiter masses · Found 1995 by radial velocity$/,
    );
    const links = within(screen.getByRole("list", { name: "Sources" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://exoplanetarchive.ipac.caltech.edu/overview/51%20Peg",
    ]);
  });

  it("VN-EXT-014: a star without known planets has no planet list", () => {
    render(<StarFacts star={by("Sirius")} />);
    expect(screen.queryByRole("list", { name: /Planets/ })).toBeNull();
  });
});
