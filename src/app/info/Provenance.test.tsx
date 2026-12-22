import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import provenance from "../../../public/ephem/provenance.json";
import type { ProvenanceFile, RefreshFile } from "../../core/ephem/provenance";
import { viewStore } from "../store/view";
import { Provenance, type ProvenanceData } from "./Provenance";

const file = provenance as unknown as ProvenanceFile;
const T2026 = 820_497_600;
const load = (refresh: RefreshFile = { objects: [] }) => {
  const d: Promise<ProvenanceData> = Promise.resolve({ file, refresh });
  return () => d;
};

afterEach(cleanup);

describe("provenance popover (T-277)", () => {
  it("VN-INF-023: choosing a read-out shows its query, retrieval date and fit error; nothing loads before", async () => {
    viewStore.getState().setTime(T2026);
    const spy = vi.fn(load());
    render(<Provenance kind="sunDistance" label="Distance from the Sun" value="170 AU" selection={-31} load={spy} />);
    const button = screen.getByRole("button", { name: "170 AU, show the source" });
    expect(button.textContent).toBe("170 AU");
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Source of Distance from the Sun" });
    const v1 = await within(dialog).findByRole("region", { name: "Source of Voyager 1" });
    expect(v1.textContent).toContain(`Retrieved${file.objects["-31"]!.retrieved}`);
    expect(v1.textContent).toContain("COMMAND='-31'");
    expect(v1.textContent).toMatch(/Fit errorat most [\d.]+ km from 20\d\d-01-01 to 20\d\d-01-01 \(limit 50 km\)/);
    expect(v1.textContent).toContain("none since it was retrieved");
    expect(within(dialog).queryByRole("region", { name: "Source of Earth" })).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("VN-INF-023: how far the last refresh moved the position; a read-out from Earth names Earth's source too", async () => {
    viewStore.getState().setTime(T2026);
    const moved = { objects: [{ id: -31, retrieved: "2026-12-21", max_km: 371.75, epoch: T2026 }] };
    render(<Provenance kind="lightTime" label="Light-time" value="23 h" selection={-31} load={load(moved)} />);
    fireEvent.click(screen.getByRole("button"));
    const v1 = await screen.findByRole("region", { name: "Source of Voyager 1" });
    expect(v1.textContent).toContain("2026-12-21: moved the position by at most 372 km (at 2026-01-01)");
    expect(screen.getByRole("region", { name: "Source of Earth" }).textContent).toContain("COMMAND='399'");
  });

  it("VN-INF-023: a satellite says it is not from Horizons; a failed load says so", async () => {
    viewStore.getState().setTime(T2026);
    render(<Provenance kind="earthDistance" label="Distance" value="6,800 km" selection={-125544} load={load()} />);
    fireEvent.click(screen.getByRole("button"));
    const iss = await screen.findByRole("region", { name: "Source of International Space Station" });
    expect(iss.textContent).toMatch(/Not from Horizons: CelesTrak/);
    cleanup();
    const fail = () => Promise.reject<ProvenanceData>(new Error("offline"));
    render(<Provenance kind="earthDistance" label="Distance" value="1 km" selection={499} load={fail} />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("The source record could not be loaded.")).toBeTruthy();
  });
});
