import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { readTraverse } from "../../core/traverse";
import { viewStore } from "../store/view";
import { afterEach, describe, expect, it } from "vitest";
import { LANDINGS } from "../../core/landings";
import { bodyType } from "./InfoPanel";
import { LandingFacts } from "./LandingFacts";

afterEach(cleanup);

const by = (n: string) => LANDINGS.find((s) => s.name === n)!;
const value = (label: string): string => {
  const dt = screen.getByText(label, { selector: "dt" });
  return (dt.nextElementSibling as HTMLElement).textContent ?? "";
};

describe("landing facts (VN-EXT-029)", () => {
  it("VN-EXT-029: date, body, coordinates with frame and source, status", () => {
    render(<LandingFacts site={by("Curiosity")} />);
    expect(value("Landed")).toBe("2012-08-06 on Mars");
    expect(value("Coordinates")).toMatch(/^4\.5895° S, 137\.4417° E/);
    expect(value("Coordinates")).toContain("planetocentric, east longitude");
    expect(value("Status")).toMatch(/^Operating/);
    expect(value("What")).toBe("Lander with a rover");
    const link = within(screen.getByRole("list")).getByRole("link");
    expect(link.getAttribute("href")).toBe("https://doi.org/10.1002/2014JE004622");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(bodyType(by("Curiosity").id)).toBe("Landing site on Mars");
  });

  it("VN-EXT-029: an uncertain site says how well it is known", () => {
    render(<LandingFacts site={by("Venera 13")} />);
    expect(value("Coordinates")).toContain("about 150 km");
    expect(bodyType(by("Venera 13").id)).toBe("Landing site on Venus");
  });

  it("VN-EXT-031: a rover's panel gives the distance driven at the time shown", async () => {
    const tr = readTraverse({
      site: 8000044,
      name: "Curiosity",
      source: "https://example.org/x.json",
      credit: "NASA/JPL-Caltech (MSL MMGIS waypoints)",
      retrieved: "2026-12-04",
      landingUtc: "2012-08-06T05:17:57Z",
      solSeconds: 88775.244,
      points: [
        [0, -4.5, 137.4, 0],
        [100, -4.6, 137.5, 4000],
      ],
    });
    viewStore.setState({ t: tr.landing + 50 * 88775.244 });
    render(<LandingFacts site={by("Curiosity")} load={() => Promise.resolve(tr)} />);
    await waitFor(() => expect(value("Driven")).toMatch(/^2\.00 km by sol 50\./));
    expect(value("Driven")).toContain("retrieved 2026-12-04");
    cleanup();
    render(<LandingFacts site={by("Apollo 11")} />);
    expect(screen.queryByText("Driven", { selector: "dt" })).toBeNull();
  });
});
