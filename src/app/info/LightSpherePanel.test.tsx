import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LIGHT_FROM } from "../../core/lighttime";
import { NEIGHBOURS } from "../../core/neighbours";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { LightSpherePanel } from "./LightSpherePanel";

// T-223 (VN-SCN-013): the light sphere tab: the date input, and each sphere's radius and the stars inside it.

afterEach(cleanup);
beforeEach(() => {
  viewStore.getState().setTime(parseUtc("2026-08-01T00:00:00Z"));
  viewStore.getState().setLightFrom(DEFAULT_LIGHT_FROM);
});

describe("light sphere panel", () => {
  it("VN-SCN-013: the radio bubble is 90 ly with Proxima Centauri first, reached in 1940", () => {
    render(<LightSpherePanel />);
    const list = screen.getByRole("list", { name: "Stars reached by radio bubble" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]!.textContent).toBe("Proxima Centauri, 4.25 ly: reached in 1940");
    expect(list.closest("section")!.querySelector("[data-light-radius]")!.textContent).toMatch(/^90 light-years out/);
  });

  it("VN-SCN-013: a date picked moves the sphere, and a star in the list is chosen with a click", () => {
    render(<LightSpherePanel />);
    expect(screen.getByRole("heading", { name: "Light from 2000-01-01" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Light that left Earth on/), { target: { value: "2020-08-01" } });
    expect(viewStore.getState().lightFrom).toBe(parseUtc("2020-08-01T00:00:00Z"));
    // six years: Proxima and Alpha Centauri, Barnard's Star; not Wolf 359 (7.9 ly)
    const list = screen.getByRole("list", { name: "Stars reached by light from 2020-08-01" });
    const names = within(list)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(names).toContain("Proxima Centauri");
    expect(names).toContain("Barnard's Star");
    expect(names).not.toContain("Wolf 359");
    act(() => fireEvent.click(within(list).getByRole("button", { name: "Barnard's Star" })));
    expect(viewStore.getState().selection).toBe(NEIGHBOURS.find((n) => n.name === "Barnard's Star")!.id);
  });

  it("VN-SCN-013: a date after the time shown has no sphere yet; a partial date is left as typed", () => {
    render(<LightSpherePanel />);
    fireEvent.change(screen.getByLabelText(/Light that left Earth on/), { target: { value: "2030-01-01" } });
    expect(screen.getByText("That light has not left Earth yet at the time shown.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Light that left Earth on/), { target: { value: "" } });
    expect(viewStore.getState().lightFrom).toBe(parseUtc("2030-01-01T00:00:00Z"));
  });
});
