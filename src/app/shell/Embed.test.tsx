import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { viewStore } from "../store/view";
import { parseUtc } from "../../core/time/scales";

vi.mock("../../scene/SceneView", () => ({ SceneView: () => <div data-testid="scene" /> }));
vi.mock("../device", () => ({
  getDevice: () => ({
    webgl2: true,
    info: { pixelRatio: 1, cores: 16, memoryGb: 8, maxTextureSize: 16384, coarsePointer: false },
  }),
}));
vi.mock("../testparams", async (original) => ({
  ...(await original<typeof import("../testparams")>()),
  testParams: { embed: true },
}));

beforeEach(() => {
  localStorage.clear();
  viewStore.setState({ t: parseUtc("2026-06-21T12:00:00Z"), paused: true });
});
afterEach(() => cleanup());

describe("embed mode", () => {
  it("VN-WEB-007: only the view, the time, play and a link to the full app", () => {
    render(<App />);
    expect(screen.getByTestId("scene")).toBeTruthy();
    expect(screen.getByRole("contentinfo", { name: "Time" }).textContent).toContain("2026");
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Play"]);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull(); // no welcome card on a first visit
  });

  it("VN-WEB-007: play and pause, by button and by keyboard", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(viewStore.getState().paused).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(viewStore.getState().paused).toBe(true);
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    expect(viewStore.getState().paused).toBe(false);
  });

  it("VN-WEB-007: the link opens the full app in a new tab at the view shown when it is used", () => {
    render(<App />);
    const link = screen.getByRole<HTMLAnchorElement>("link", { name: /Vastness/ });
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    const before = link.href;
    viewStore.setState({ t: parseUtc("2030-01-01T00:00:00Z") });
    fireEvent.pointerDown(link);
    expect(link.href).not.toBe(before);
    expect(link.href).toContain("2030-01-01");
    expect(new URL(link.href).search).toBe(""); // not the embed again
  });
});
