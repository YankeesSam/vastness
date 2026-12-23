import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { openHcs } from "../../core/spaceweather/hcs";
import { decodeHcs } from "../../core/spaceweather/hcsfile";
import { formatUtc, parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { CurrentSheetPanel } from "./CurrentSheetPanel";

// T-288 (VN-SCN-031): the current sheet's tab, on the shipped maps.

const file = readFileSync("public/spaceweather/hcs.bin");
const maps = openHcs(decodeHcs(new Uint8Array(file).buffer));

afterEach(cleanup);

describe("current sheet panel (T-288)", () => {
  it("VN-SCN-031: lists Earth's sector crossings about the time shown and goes to one", () => {
    viewStore.getState().setTime(parseUtc("2009-04-01T00:00:00Z"));
    render(<CurrentSheetPanel maps={maps} />);
    const rows = screen.getByLabelText("Earth's crossings of the current sheet").querySelectorAll("li");
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0]!.dataset.crossing).not.toBe(rows[1]!.dataset.crossing);
    expect(screen.queryByRole("note")).toBeNull();
    const day = rows[0]!.querySelector("button")!.textContent!;
    fireEvent.click(rows[0]!.querySelector("button")!);
    expect(formatUtc(viewStore.getState().t, 0).slice(0, 10)).toBe(day);
    expect(viewStore.getState().paused).toBe(true);
  });

  it("VN-SCN-031: says when the maps have ended or not begun", () => {
    viewStore.getState().setTime(parseUtc("2026-12-01T00:00:00Z"));
    render(<CurrentSheetPanel maps={maps} />);
    expect(screen.getByRole("note").textContent).toContain("The maps shipped end on 2025-");
    cleanup();
    viewStore.getState().setTime(parseUtc("1970-01-01T00:00:00Z"));
    render(<CurrentSheetPanel maps={maps} />);
    expect(screen.getByText("The maps begin on 1976-05-27.")).toBeTruthy();
    expect(screen.queryByLabelText("Earth's crossings of the current sheet")).toBeNull();
  });
});
