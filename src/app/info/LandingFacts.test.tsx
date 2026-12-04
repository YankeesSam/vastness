import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { readTraverse } from "../../core/traverse";
import { viewStore } from "../store/view";
import { afterEach, describe, expect, it } from "vitest";
import { LANDINGS, surfaceOffset } from "../../core/landings";
import type { Ephemeris } from "../../core/ephem/ephemeris";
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

describe("local night at a landing site (T-155)", () => {
  /** An ephemeris with the body at the origin and the Sun 1e8 km along `dir` times the site's up. */
  function sunAt(site: ReturnType<typeof by>, dir: 1 | -1): Ephemeris {
    const up = new Float64Array(3);
    surfaceOffset(site, viewStore.getState().t, up);
    const n = Math.hypot(up[0]!, up[1]!, up[2]!);
    return {
      state: (id: number, _t: number, out: Float64Array) => {
        out.fill(0);
        if (id === 10) for (let k = 0; k < 3; k++) out[k] = (dir * 1e8 * up[k]!) / n;
        return "ok";
      },
    } as unknown as Ephemeris;
  }

  it("VN-INF-001: a note says when the site is in local night, and none by day", () => {
    const site = by("Apollo 11");
    render(<LandingFacts site={site} eph={sunAt(site, -1)} />);
    expect(screen.getByText(/^Local night: the Sun is 90° below the horizon at Apollo 11/)).toBeTruthy();
    cleanup();
    render(<LandingFacts site={site} eph={sunAt(site, 1)} />);
    expect(screen.queryByText(/Local night/)).toBeNull();
  });
});
