import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NEIGHBOURS, BLACK_HOLES } from "../../core/neighbours";
import { EXO_HOSTS } from "../../core/exoplanets";
import { InfoPanel } from "./InfoPanel";
import { viewStore } from "../store/view";
import { StarFacts } from "./StarFacts";
import { parseUtc } from "../../core/time/scales";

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

  it("VN-INF-016: the moment of Earth's history whose light reaches the star at the time shown", () => {
    viewStore.getState().setTime(parseUtc("2026-07-01T00:00:00Z"));
    render(<StarFacts star={by("Proxima Centauri")} />);
    expect(value("Earth's light arriving now")).toMatch(/^left Earth in about 2022Light takes a year/);
    cleanup();
    render(<StarFacts star={by("Gaia BH1")} />);
    // its parallax's distance in light-years before 2026.5
    const year = Math.floor(2026.5 - (1000 / by("Gaia BH1").plxMas) * 3.261563777);
    expect(value("Earth's light arriving now")).toMatch(new RegExp(`^left Earth in about ${year}Light`));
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

  // T-183
  it("VN-EXT-032: a radius from a cited paper where no diameter was measured, with the paper among the sources", () => {
    render(<StarFacts star={by("Sirius B")} />);
    expect(value("Distance from the Sun")).toContain(
      "From Sirius's parallax, 379.21 mas (SIMBAD): one distance for the system.",
    );
    // 0.008098 Rsun (Bond et al. 2017): 5,630 km, a little smaller than Earth
    expect(value("Radius")).toMatch(
      /^0\.00810 R☉ \(5,630 km\)As published, 0\.008098 ± 0\.000046 R☉ \(2017ApJ\.\.\.840\.\.\.70B\)/,
    );
    const links = within(screen.getByRole("list", { name: "Sources" })).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toContain("Radius: 2017ApJ...840...70B");
  });

  // T-184
  it("VN-EXT-032: companions at the date shown, each chosen with a click", () => {
    // B2026.0
    viewStore.setState({ t: ((2026 - 1900) * 365.242198781 + 2415020.31352 - 2451545) * 86400 });
    render(<StarFacts star={by("Sirius")} />);
    const list = screen.getByRole("list", { name: "Companions" });
    // ORB6 BdH2017 at 2026.0: 11.163 arcsec; 11.163 / 0.37921 = 29.4 au
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Sirius B: 11.2″ at 57°, 29.4 au apart across the line of sight"]);
    expect(value("Companions")).toContain("Sixth Orbit Catalog (WDS ORB6: BdH2017)");
    fireEvent.click(within(list).getByRole("button", { name: "Sirius B" }));
    expect(viewStore.getState().selection).toBe(by("Sirius B").id);
    cleanup();
    render(<StarFacts star={by("Castor")} />);
    expect(value("Companions")).toContain("the rest from their catalogue positions (SIMBAD)");
    cleanup();
    render(<StarFacts star={by("Vega")} />);
    expect(screen.queryByText("Companions", { selector: "dt" })).toBeNull();
  });
});

// T-195: components with their papers' values
describe("binary components (VN-EXT-032)", () => {
  it("VN-EXT-032: a binary's components give their papers' radius, temperature and orbit", () => {
    render(<StarFacts star={by("Capella Aa")} />);
    expect(value("Radius")).toMatch(/^12\.0 R☉/);
    expect(value("Radius")).toContain("As published, 11.98 ± 0.57 R☉ (2015ApJ...807...26T)");
    expect(value("Effective temperature")).toMatch(/^4,970 K/);
    expect(value("Effective temperature")).toContain("As published, ± 50 K (2015ApJ...807...26T)");
    expect(value("Companions")).toMatch(/^Capella Ab: 0\.0[45]\d+″ at \d+°, 0\.\d+ au apart/);
    expect(value("Companions")).toContain("Sixth Orbit Catalog (WDS ORB6: Trr2015)");
    const links = within(screen.getByRole("list", { name: "Sources" })).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toContain("Radius and temperature: 2015ApJ...807...26T");
    cleanup();
    render(<StarFacts star={by("Epsilon Indi Ba")} />);
    expect(value("Radius")).toContain("log L/L☉ = −4.691");
    expect(value("Companions")).toContain("Epsilon Indi Bb");
    expect(value("Companions")).toContain("By the orbit of Chen et al. 2022 (2022AJ....163..288C");
    expect(value("Companions")).toContain("the rest from their catalogue positions (SIMBAD)");
  });
});
