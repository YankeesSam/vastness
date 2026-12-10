import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SrsDay } from "../../core/spaceweather/types";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { SolarCycleChart } from "./SolarCycleChart";

// T-230 (VN-INF-019): a made-up record 2000-2011 whose daily number follows a sine with peaks in mid-2002 and a
// trough in mid-2008 (a 12-year period), and two storms: one of Kp 8 that is marked, one of Kp 7 that is not.

const days: SrsDay[] = [];
for (let y = 2000; y <= 2011; y++)
  for (let m = 1; m <= 12; m++) {
    const f = (y - 2002 + (m - 6.5) / 12) / 12; // phase in cycles, peak at mid-2002
    const ssn = Math.round(100 + 90 * Math.cos(2 * Math.PI * f));
    days.push({ date: `${y}-${String(m).padStart(2, "0")}-01`, ssn, regions: null });
  }

const storm = (iso: string, kpMax: number) => ({ id: iso, start: iso, kpMax, kp: [], cmes: [], t: parseUtc(iso) });
const storms = [storm("2003-10-29T06:00:00Z", 9), storm("2005-01-01T00:00:00Z", 7)];

afterEach(cleanup);

describe("solar cycle chart (VN-INF-019)", () => {
  it("VN-INF-019: on request, the chart with its maxima, minima and strong storms; dates move the time", async () => {
    act(() => viewStore.getState().setTime(parseUtc("2005-01-01T00:00:00Z")));
    render(<SolarCycleChart storms={storms} load={() => Promise.resolve(days)} />);
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Chart the solar cycle" }));
    const img = await screen.findByRole("img", { name: "Sunspot number by month since 1996" });
    const summary = screen.getByRole("list", { name: "Solar cycle summary" });
    expect(summary.textContent).toContain("Smoothed maximum 2002-0");
    expect(summary.textContent).toContain("Smoothed minimum 2008-0");
    expect(summary.textContent).toContain("Kp 8 or more (red marks, DONKI since 2010): 2003-10-29");
    expect(summary.textContent).not.toContain("2005-01-01");
    expect(img.querySelector("[data-cursor]")).not.toBeNull();
    expect(img.querySelectorAll("title").length).toBe(3); // a maximum, a minimum, one storm
    fireEvent.click(screen.getByRole("button", { name: "2003-10-29" }));
    expect(viewStore.getState().t).toBe(storms[0]!.t);
  });

  it("VN-INF-019: says so when the record cannot be loaded", async () => {
    render(<SolarCycleChart storms={[]} load={() => Promise.reject(new Error("offline"))} />);
    fireEvent.click(screen.getByRole("button", { name: "Chart the solar cycle" }));
    expect(await screen.findByText("The sunspot record could not be loaded.")).toBeTruthy();
  });
});
