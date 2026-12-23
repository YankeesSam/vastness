import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NO_FRAME } from "../../core/pathframe";
import { viewStore } from "../store/view";
import { PathFrameControl } from "./PathFrameControl";

afterEach(() => {
  cleanup();
  viewStore.getState().setPathFrame(NO_FRAME);
});

describe("path frame control (T-226)", () => {
  it("VN-SCN-014: picks the body the paths are seen from; none by default", () => {
    render(<PathFrameControl />);
    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Paths seen from" });
    expect(select.value).toBe("");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect([...select.options].map((o) => o.text)).toContain("Earth");
    fireEvent.change(select, { target: { value: "399" } });
    expect(viewStore.getState().pathFrame).toEqual({ centre: 399, rotating: false });
    fireEvent.change(select, { target: { value: "" } });
    expect(viewStore.getState().pathFrame.centre).toBeNull();
  });

  it("VN-SCN-015: turning names the centre's primary: the Sun for Earth, Earth for the Moon", () => {
    viewStore.getState().setPathFrame({ centre: 399, rotating: false });
    render(<PathFrameControl />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Turn with the Sun-Earth line" }));
    expect(viewStore.getState().pathFrame).toEqual({ centre: 399, rotating: true });
    fireEvent.change(screen.getByRole("combobox", { name: "Paths seen from" }), { target: { value: "301" } });
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "Turn with the Earth-Moon line" });
    expect(box.checked).toBe(true);
    expect(viewStore.getState().pathFrame).toEqual({ centre: 301, rotating: true });
  });

  it("VN-SCN-033: the Galaxy is a choice, and does not turn", () => {
    viewStore.getState().setPathFrame({ centre: 399, rotating: true });
    render(<PathFrameControl />);
    fireEvent.change(screen.getByRole("combobox", { name: "Paths seen from" }), { target: { value: "0" } });
    expect(viewStore.getState().pathFrame).toEqual({ centre: 0, rotating: false });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
