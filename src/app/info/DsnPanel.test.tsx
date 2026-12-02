import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DsnFile } from "../../core/dsn/types";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { DsnPanel } from "./DsnPanel";

const file: DsnFile = {
  credit: "Deep Space Network activity from NASA/JPL DSN Now",
  source: "https://eyes.nasa.gov/dsn/data/dsn.xml",
  retrieved: "2026-12-02",
  time: "2026-12-02T16:21:51Z",
  complexes: [
    { id: "cdscc", name: "Canberra", lat: -35.2, lon: 149 },
    { id: "gdscc", name: "Goldstone", lat: 35.2, lon: -116.9 },
    { id: "mdscc", name: "Madrid", lat: 40.2, lon: -4.2 },
  ],
  dishes: [
    {
      id: "DSS43",
      name: "DSS 43",
      complex: "cdscc",
      type: "70M",
      azimuth: 48,
      elevation: 27,
      activity: "Spacecraft Telemetry, Tracking, and Command",
      links: [
        {
          craft: -61,
          code: "JNO",
          name: "Juno",
          rangeKm: 747e6,
          rtltS: 4990,
          up: { bps: 0, band: "X" },
          down: { bps: 152800, band: "X" },
        },
      ],
    },
    {
      id: "DSS14",
      name: "DSS 14",
      complex: "gdscc",
      type: "70M",
      azimuth: 0,
      elevation: 90,
      activity: "Engineering Upgrades",
      links: [],
    },
    {
      id: "DSS63",
      name: "DSS 63",
      complex: "mdscc",
      type: "70M",
      azimuth: 254,
      elevation: 35,
      activity: "Spacecraft Telemetry, Tracking, and Command",
      links: [
        { craft: -31, code: "VGR1", name: "Voyager 1", rangeKm: 2.59e10, rtltS: 173000, down: { bps: 40, band: "X" } },
      ],
    },
  ],
};

afterEach(() => {
  cleanup();
  viewStore.getState().sendCommand(null);
  viewStore.getState().select(null);
});

describe("DSN panel", () => {
  it("VN-EXT-012: the snapshot's time, each complex's dishes, what they track, rates and light-time, credited", () => {
    viewStore.getState().setTime(parseUtc("2026-12-02T16:21:51"));
    render(<DsnPanel file={file} />);
    expect(screen.getByText(/Snapshot of DSN Now at 2026-12-02 16:21 UTC/)).toBeTruthy();
    const madrid = screen.getByRole("list", { name: "Madrid" });
    expect(madrid.textContent).toContain("DSS 63 (70 m)");
    expect(madrid.textContent).toContain("Voyager 1");
    expect(madrid.textContent).toContain("down 40 b/s (X band)");
    expect(madrid.textContent).toContain("round trip 48 h 03 m 20 s");
    const canberra = screen.getByRole("list", { name: "Canberra" });
    expect(canberra.textContent).toContain("up (X band), down 152.8 kb/s (X band)");
    expect(screen.getByRole("list", { name: "Goldstone" }).textContent).toContain(
      "DSS 14 (70 m): Engineering Upgrades",
    );
    expect(screen.getByRole("link", { name: /DSN Now/ }).getAttribute("href")).toBe(
      "https://eyes.nasa.gov/dsn/dsn.html",
    );
  });

  it("VN-EXT-012, VN-EXT-004: away from the snapshot it says so and offers to go there; a tracked spacecraft takes a command", () => {
    viewStore.getState().setTime(parseUtc("2026-01-01T00:00:00"));
    render(<DsnPanel file={file} />);
    expect(screen.getByText(/Links are drawn within an hour of it/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Go to the snapshot" }));
    expect(viewStore.getState().t).toBe(parseUtc("2026-12-02T16:21:51"));
    expect(viewStore.getState().paused).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Send a command to Voyager 1" }));
    expect(viewStore.getState().selection).toBe(-31);
    expect(viewStore.getState().command).toEqual({ craft: -31, sent: parseUtc("2026-12-02T16:21:51") });
    // only spacecraft in the catalog (with an ephemeris) can be followed
    expect(screen.queryByRole("button", { name: "Send a command to Juno" })).toBeTruthy();
  });
});
