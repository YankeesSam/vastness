import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseUtc } from "../../core/time/scales";
import { createViewStore } from "../store/view";
import { Export, exportCredits, exportName, exportSize } from "./Export";

afterEach(() => cleanup());

describe("export", () => {
  it("VN-WEB-006: the picture is the chosen multiple of the window size", () => {
    expect(exportSize(1280, 720, 1, 16384)).toEqual({ width: 1280, height: 720, scale: 1 });
    expect(exportSize(1280, 720, 2, 16384)).toEqual({ width: 2560, height: 1440, scale: 2 });
    expect(exportSize(1280, 720, 4, 16384)).toEqual({ width: 5120, height: 2880, scale: 4 });
    expect(exportSize(1001, 333, 3, 16384)).toEqual({ width: 3003, height: 999, scale: 3 });
  });

  it("VN-WEB-006: a multiple past the GPU's largest drawing buffer is cut to the largest that fits", () => {
    const s = exportSize(2560, 1440, 4, 8192);
    expect(s.width).toBeLessThanOrEqual(8192);
    expect(s.height).toBeLessThanOrEqual(8192);
    expect(s.scale).toBeCloseTo(3.2, 10);
    expect(s.width).toBe(8192);
    expect(s.height).toBe(4608);
  });

  it("VN-WEB-006: the credits name Horizons always and the sources of each layer shown", () => {
    const store = createViewStore({ t: parseUtc("2026-01-01T00:00:00Z") });
    const base = exportCredits(store.getState());
    expect(base[0]).toBe("Vastness · 2026-01-01 00:00:00 UTC");
    expect(base.some((l) => l.includes("NASA/JPL Horizons"))).toBe(true);
    expect(base.some((l) => l.includes("Solar System Scope"))).toBe(true); // textures on by default
    expect(base.some((l) => l.includes("Yale Bright Star Catalogue"))).toBe(true); // stars on by default
    expect(base.some((l) => l.includes("ESO/S. Brunier"))).toBe(false); // Milky Way off by default

    store.getState().setLayer("milkyway", true);
    store.getState().setLayer("textures", false);
    const more = exportCredits(store.getState());
    expect(more.some((l) => l.includes("ESO/S. Brunier (CC BY 4.0)"))).toBe(true);
    expect(more.some((l) => l.includes("Solar System Scope"))).toBe(false);
  });

  it("VN-WEB-006: file names carry the time shown", () => {
    expect(exportName(parseUtc("2015-07-14T11:49:57Z"), "png")).toBe("vastness-2015-07-14T11-49-57Z.png");
    expect(exportName(parseUtc("2015-07-14T11:49:57Z"), "webm")).toBe("vastness-2015-07-14T11-49-57Z.webm");
  });

  it("VN-WEB-006: Save picture captures at the chosen multiple and offers the PNG", async () => {
    const store = createViewStore({ t: parseUtc("2026-01-01T00:00:00Z") });
    const blob = new Blob(["png"], { type: "image/png" });
    const picture = vi.fn(() => Promise.resolve({ blob, width: 2560, height: 1440 }));
    const capture = { picture, record: vi.fn() };
    const save = vi.fn();
    render(<Export store={store} capture={capture} save={save} onClose={() => {}} recordable={false} />);
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "2" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    });
    expect(picture).toHaveBeenCalledWith(2, expect.arrayContaining(["Vastness · 2026-01-01 00:00:00 UTC"]));
    expect(save).toHaveBeenCalledWith(blob, "vastness-2026-01-01T00-00-00Z.png");
    expect(screen.getByRole("status").textContent).toBe("Saved 2560 × 1440 PNG");
    // without MediaRecorder the time-lapse says why instead of offering a button that cannot work
    expect(screen.queryByRole("button", { name: "Record time-lapse" })).toBeNull();
    expect(screen.getByText(/cannot record video/)).toBeTruthy();
  });

  it("VN-WEB-006: a recording that caught no frames says so instead of saving an empty file (D-042)", async () => {
    vi.stubGlobal("MediaRecorder", { isTypeSupported: () => true });
    try {
      const store = createViewStore({ t: parseUtc("2026-01-01T00:00:00Z") });
      const recording = { stop: vi.fn(() => Promise.resolve(new Blob([], { type: "video/webm" }))), cancel: vi.fn() };
      const capture = { picture: vi.fn(), record: vi.fn(() => recording) };
      const save = vi.fn();
      render(<Export store={store} capture={capture} save={save} onClose={() => {}} recordable />);
      fireEvent.click(screen.getByRole("button", { name: "Record time-lapse" }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /^Stop and save/ }));
      });
      expect(recording.stop).toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      expect(screen.getByRole("status").textContent).toBe("Nothing was recorded: the view drew no frames");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
