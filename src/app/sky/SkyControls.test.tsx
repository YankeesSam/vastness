import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_SKY, viewStore } from "../store/view";
import { SkyControls } from "./SkyControls";

describe("SkyControls", () => {
  afterEach(() => {
    cleanup();
    viewStore.getState().setSky(DEFAULT_SKY);
    viewStore.getState().setDeepYears(0);
  });

  it("VN-SCN-007, VN-SCN-005: sliders dim the stars and set the Sun's glow brightness and size", () => {
    render(<SkyControls />);
    const stars = screen.getByRole("slider", { name: "Star brightness" });
    expect((stars as HTMLInputElement).value).toBe(String(DEFAULT_SKY.stars));
    fireEvent.change(stars, { target: { value: "0" } });
    expect(viewStore.getState().sky.stars).toBe(0);
    fireEvent.change(screen.getByRole("slider", { name: "Sun glow brightness" }), { target: { value: "1.5" } });
    fireEvent.change(screen.getByRole("slider", { name: "Sun glow size" }), { target: { value: "2" } });
    expect(viewStore.getState().sky).toEqual({ ...DEFAULT_SKY, stars: 0, glow: 1.5, glowSize: 2 });
  });

  it("VN-SCN-007: a slider dims the Milky Way image", () => {
    render(<SkyControls />);
    const mw = screen.getByRole("slider", { name: "Milky Way brightness" });
    expect((mw as HTMLInputElement).value).toBe(String(DEFAULT_SKY.milkyway));
    fireEvent.change(mw, { target: { value: "0.25" } });
    expect(viewStore.getState().sky.milkyway).toBe(0.25);
  });

  it("VN-SCN-023: a deep-time slider moves the stars up to 100,000 years either way, with a reset", () => {
    render(<SkyControls />);
    const deep = screen.getByRole("slider", { name: "Star epoch, years from now" }) as HTMLInputElement;
    expect(deep.min).toBe("-100000");
    expect(deep.max).toBe("100000");
    expect(deep.value).toBe("0");
    fireEvent.change(deep, { target: { value: "-50000" } });
    expect(viewStore.getState().deepYears).toBe(-50000);
    expect(screen.getByText("50,000 years ago")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stars to today" }));
    expect(viewStore.getState().deepYears).toBe(0);
    expect(screen.getByText("today")).toBeTruthy();
  });
});
