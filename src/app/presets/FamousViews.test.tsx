import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AU_KM } from "../../core/constants";
import { createEphemeris, type EphemerisManifest } from "../../core/ephem/ephemeris";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { FamousViews } from "./FamousViews";

// T-247 (VN-TIM-006): the famous views in the Views section, on the shipped ephemeris (F3).

const dir = "public/ephem/"; // from the repository root (jsdom's import.meta.url is not a file URL)
const manifest = JSON.parse(readFileSync(`${dir}manifest.json`, "utf8")) as EphemerisManifest;
const eph = () => Promise.resolve(createEphemeris(manifest, async (file) => readFileSync(dir + file)));

afterEach(cleanup);

describe("FamousViews", () => {
  it("VN-TIM-006: offers Pale Blue Dot and the Day the Earth Smiled, not Earthrise; a view sets time and camera", async () => {
    render(<FamousViews ephemeris={eph()} />);
    const list = await screen.findByRole("list", { name: "Famous views" });
    expect([...list.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Pale Blue Dot",
      "The Day the Earth Smiled",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Pale Blue Dot" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Voyager 1"));
    const s = viewStore.getState();
    expect(s.paused).toBe(true);
    expect(s.t).toBe(parseUtc("1990-02-14T04:48:00Z"));
    expect(s.cameraRequest!.target).toBe(399);
    expect(s.cameraRequest!.distanceKm / AU_KM).toBeGreaterThan(39);
  });

  it("offers nothing without the ephemeris", async () => {
    const { container } = render(<FamousViews ephemeris={Promise.reject(new Error("offline"))} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(container.textContent).toBe("");
  });
});
