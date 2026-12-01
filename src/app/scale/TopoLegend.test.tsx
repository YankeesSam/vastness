// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, expect, it } from "vitest";
import { viewStore } from "../store/view";
import { TopoLegend } from "./TopoLegend";

const initial = viewStore.getState();
afterEach(() => {
  cleanup();
  viewStore.setState(initial, true);
});

it("VN-SCN-006: the legend names the followed body's elevation range while topography is on", () => {
  render(<TopoLegend />);
  expect(screen.queryByRole("note")).toBeNull();
  act(() => {
    viewStore.getState().setLayer("topography", true);
    viewStore.getState().setFollowing(499);
  });
  const note = screen.getByRole("note", { name: "Elevation colours" });
  expect(note.textContent).toBe("\u22128 kmMars: height above the areoid12 km");
  act(() => viewStore.getState().setFollowing(599));
  expect(screen.queryByRole("note")).toBeNull();
});
