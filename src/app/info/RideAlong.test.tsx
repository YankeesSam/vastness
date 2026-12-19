import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AttitudeIndexFile, AttitudeTrack, PointingEntry } from "../../core/attitude/track";
import { viewStore } from "../store/view";
import { RideAlong } from "./RideAlong";

// T-258 (VN-CAM-007): the ride-along option for a spacecraft with camera pointing, and why it is not offered.

const ins = (id: string, name: string) => ({
  id,
  name,
  frame: id,
  turn: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  boresight: [0, 0, 1],
  corners: [
    [0.01, 0.01, 1],
    [-0.01, 0.01, 1],
    [-0.01, -0.01, 1],
    [0.01, -0.01, 1],
  ],
});

// images at 10,000 s and every 100 s to 20,000 s
const times = Float64Array.from({ length: 101 }, (_, i) => 10_000 + 100 * i);
const track: AttitudeTrack = {
  frame: -31101,
  runFirst: Uint32Array.of(0),
  runCount: Uint32Array.of(times.length),
  times,
  quats: Float64Array.from({ length: 4 * times.length }, (_, i) => (i % 4 === 0 ? 1 : 0)),
};
const pointing: PointingEntry = {
  file: "voyager-1-issna.bin",
  frame: "VG1_ISSNA",
  tolerance_s: 600,
  spans: [[10_000, 20_000]],
  instruments: [ins("issna", "Narrow-angle camera (ISS)"), ins("isswa", "Wide-angle camera (ISS)")],
  note: "QMW C-kernels",
};
const index = (p: PointingEntry | undefined): Promise<AttitudeIndexFile> =>
  Promise.resolve({
    tolerance_deg: 0.1,
    credit: "",
    craft: {
      "voyager-1": {
        file: "voyager-1.bin",
        ids: [-31],
        body_frame: "VG1_SC_BUS",
        turn: { primary: { model: [0, 1, 0], body: [0, 0, -1] }, secondary: { model: [0, 0, -1], body: [0, 1, 0] } },
        runs: [],
        note: "",
        ...(p ? { pointing: p } : {}),
      },
    },
  });
const load = () => Promise.resolve(track);

afterEach(() => {
  cleanup();
  viewStore.getState().setRide(null);
});

describe("ride along", () => {
  it("VN-CAM-007: offered near an image: rides along the chosen instrument and stops", async () => {
    viewStore.getState().setTime(15_030);
    render(<RideAlong craft={-31} name="Voyager 1" attitudeIndex={index(pointing)} pointing={load} />);
    const region = await screen.findByRole("region", { name: "Ride along" });
    const wide = await screen.findByRole("button", { name: "Ride along the Wide-angle camera (ISS)" });
    await waitFor(() => expect((wide as HTMLButtonElement).disabled).toBe(false));
    expect(region.querySelector("[data-ride-offer]")!.getAttribute("data-ride-offer")).toBe("yes");
    fireEvent.click(wide);
    expect(viewStore.getState().ride).toEqual({ craft: -31, instrument: "isswa" });
    expect(region.textContent).toContain("Looking along the Wide-angle camera (ISS)");
    fireEvent.click(screen.getByRole("button", { name: "Stop riding" }));
    expect(viewStore.getState().ride).toBeNull();
  });

  it("VN-CAM-007: outside the pointing span, or with no image within the tolerance, the option says why", async () => {
    viewStore.getState().setTime(50_000);
    let loads = 0;
    const counted = () => {
      loads++;
      return load();
    };
    render(<RideAlong craft={-31} name="Voyager 1" attitudeIndex={index(pointing)} pointing={counted} />);
    const region = await screen.findByRole("region", { name: "Ride along" });
    await waitFor(() => expect(region.textContent).toContain("Voyager 1's camera pointing covers only 2000-01-01"));
    const narrow = screen.getByRole("button", { name: "Ride along the Narrow-angle camera (ISS)" });
    expect((narrow as HTMLButtonElement).disabled).toBe(true);
    expect(loads).toBe(0); // the track is fetched only inside an encounter
    // inside the span but between images: a gap is made by a track whose images stop at 12,000 s
    cleanup();
    const sparse = { ...track, times: Float64Array.of(10_000, 12_000), runCount: Uint32Array.of(2) };
    act(() => viewStore.getState().setTime(19_000));
    render(
      <RideAlong
        craft={-31}
        name="Voyager 1"
        attitudeIndex={index(pointing)}
        pointing={() => Promise.resolve(sparse)}
      />,
    );
    const r2 = await screen.findByRole("region", { name: "Ride along" });
    await waitFor(() =>
      expect(r2.textContent).toContain("No image within 10 minutes of this time; the nearest was taken 2000-01-01 15:"),
    );
  });

  it("a spacecraft without camera pointing shows no ride-along section", async () => {
    render(<RideAlong craft={-31} name="Voyager 1" attitudeIndex={index(undefined)} pointing={load} />);
    await act(() => Promise.resolve());
    expect(screen.queryByRole("region", { name: "Ride along" })).toBeNull();
  });
});
