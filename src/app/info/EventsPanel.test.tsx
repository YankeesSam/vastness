import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "../../core/ephem/ephemeris";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { EventsPanel, catalogEvents } from "./EventsPanel";

// T-246 (VN-INF-021): the events finder panel on the shipped ephemeris (F3): a list around the time shown, each with a
// jump to its time, and next/previous.

const dir = "public/ephem/"; // F3, from the repository root (jsdom's import.meta.url is not a file URL)
const manifest = JSON.parse(readFileSync(`${dir}manifest.json`, "utf8")) as EphemerisManifest;
const eph = () => Promise.resolve(createEphemeris(manifest, async (file) => readFileSync(dir + file)));

afterEach(cleanup);
beforeEach(() => viewStore.getState().setTime(parseUtc("2024-03-01T00:00:00Z")));

const MIN = 60;

describe("EventsPanel", () => {
  it("VN-INF-021: lists the events around the time shown; Go jumps to the 2024-04-08 total solar eclipse", async () => {
    render(<EventsPanel ephemeris={eph()} />);
    const list = await screen.findByRole("list", { name: "Events" }, { timeout: 20_000 });
    const item = within(list)
      .getAllByRole("listitem")
      .find((li) => li.textContent!.includes("2024-04-08 18:"))!;
    expect(item.textContent).toContain("Total solar eclipse");
    expect(item.textContent).not.toContain("(total)");
    // the first event after the time of the search is marked
    expect(list.querySelector('[aria-current="true"]')!.textContent).toContain("2024-03-");
    fireEvent.click(within(item).getByRole("button", { name: /Go to Total solar eclipse/ }));
    expect(Math.abs(viewStore.getState().t - parseUtc("2024-04-08T18:17:16Z"))).toBeLessThan(10 * MIN);
    expect(viewStore.getState().paused).toBe(true);
    // a catalog flyby inside the window is listed too
    expect(list.textContent).toContain("JUICE: Earth flyby");
  }, 30_000);

  it("VN-INF-021: next and previous step through the list from the time shown", async () => {
    render(<EventsPanel ephemeris={eph()} />);
    await screen.findByRole("list", { name: "Events" }, { timeout: 20_000 });
    viewStore.getState().setTime(parseUtc("2024-04-01T00:00:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Next event" }));
    const next = viewStore.getState().t;
    expect(next).toBeGreaterThan(parseUtc("2024-04-01T00:00:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Next event" }));
    expect(viewStore.getState().t).toBeGreaterThan(next);
    fireEvent.click(screen.getByRole("button", { name: "Previous event" }));
    expect(viewStore.getState().t).toBe(next);
  }, 30_000);

  it("shows a note while the ephemeris is missing", async () => {
    render(<EventsPanel ephemeris={Promise.reject(new Error("offline"))} />);
    await waitFor(() => expect(screen.getByText(/could not be loaded/)).toBeTruthy());
  });

  it("catalogEvents takes every spacecraft's dated events with its name", () => {
    const ev = catalogEvents();
    expect(ev).toContainEqual({
      id: -31,
      name: "Voyager 1",
      date: "1979-03-05",
      kind: "flyby",
      label: "Jupiter flyby",
    });
  });
});
