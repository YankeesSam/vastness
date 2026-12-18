import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseUtc } from "../../core/time/scales";
import elementsJson from "../../../testdata/passes/elements.json";
import { PassesPanel, passSatellites, type ElementsFile } from "./PassesPanel";

// T-252 (VN-INF-022): the panel over the fixed elements of testdata/passes (the same the core test checks against
// Skyfield), so a refresh of data/satellites.json does not move it.

const elements = elementsJson as unknown as ElementsFile;
const sats = passSatellites(elements);
const NEW_YORK = { lat: 40.7128, lon: -74.006, height: 0.01 };
const START = parseUtc("2026-12-15T00:00:00");

afterEach(cleanup);

describe("satellite passes panel", () => {
  it("VN-INF-022: lists the visible passes with rise, highest and set, and a magnitude", () => {
    render(<PassesPanel place={NEW_YORK} t={START} sats={sats} />);
    const table = screen.getByRole("table", { name: "Passes" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.getAttribute("data-visible")).toBe("1");
    // Tiangong at dusk on 15 December: up 22:30, highest 22:35 at 30 deg, down 22:40 (Skyfield)
    const css = rows.find((r) => r.textContent!.includes("22:35"))!;
    expect(css.getAttribute("data-pass")).toBe("48274");
    expect(css.textContent).toMatch(/22:30 \w+.*22:35 30° \w+.*22:40 \w+/);
    expect(css.textContent).toMatch(/[−\d]\d?\.\d$/);
  });

  it("VN-INF-022: all passes on request, the dark ones named as in Earth's shadow or in a light sky", () => {
    render(<PassesPanel place={NEW_YORK} t={START} sats={sats} />);
    const visible = within(screen.getByRole("table", { name: "Passes" })).getAllByRole("row").length;
    fireEvent.click(screen.getByRole("checkbox", { name: /Only passes you can see/ }));
    const rows = within(screen.getByRole("table", { name: "Passes" })).getAllByRole("row");
    // 52 passes over New York in three days (Skyfield); the visible ones are a few of them
    expect(rows.length - 1).toBe(52);
    expect(visible).toBeLessThan(rows.length);
    expect(screen.getAllByText("in Earth's shadow").length).toBeGreaterThan(0);
    expect(screen.getAllByText("sky too light").length).toBeGreaterThan(0);
  });

  it("VN-INF-022: Show points the sky at the pass", () => {
    const onShow = vi.fn();
    render(<PassesPanel place={NEW_YORK} t={START} sats={sats} onShow={onShow} />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Show / })[0]!);
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(onShow.mock.calls[0]![0].max.alt).toBeGreaterThan(0);
  });

  it("VN-CAT-007: no passes from elements a month out of date", () => {
    render(<PassesPanel place={NEW_YORK} t={START + 40 * 86400} sats={sats} />);
    expect(screen.getByRole("note").textContent).toMatch(/hold for 14 days/);
    expect(screen.queryByRole("table")).toBeNull();
  });
});
