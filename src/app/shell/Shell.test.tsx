import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { buildInfo } from "../build-info";
import { PREFS_KEY } from "../settings/prefs";
import { GROUPS } from "../objects/search";
import { viewStore } from "../store/view";
import { parseUtc } from "../../core/time/scales";

// WebGL is not available in jsdom; the 3D view is covered by the e2e smoke test (T-005).
vi.mock("../../scene/SceneView", () => ({ SceneView: () => <div data-testid="scene" /> }));
// A desktop with WebGL 2 (the fallback view without it: src/app/fallback).
vi.mock("../device", () => ({
  getDevice: () => ({
    webgl2: true,
    info: { pixelRatio: 1, cores: 16, memoryGb: 8, maxTextureSize: 16384, coarsePointer: false },
  }),
}));

beforeEach(() => localStorage.clear());

/** T-152: opens the Layers popover at a tab ("Layers" or "Sky and quality"). */
function openLayers(tab: "Layers" | "Sky and quality" = "Layers"): HTMLElement {
  if (!screen.queryByRole("dialog", { name: "Layers" }))
    fireEvent.click(screen.getByRole("button", { name: "Layers" }));
  const dialog = screen.getByRole("dialog", { name: "Layers" });
  fireEvent.click(within(dialog).getByRole("tab", { name: tab }));
  return dialog;
}
afterEach(() => cleanup());

describe("app shell", () => {
  it("T-153 VN-ACC-001: skip links move focus to the view and to the time bar", () => {
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Skip links" });
    fireEvent.click(within(nav).getByRole("link", { name: "Skip to the view" }));
    expect(document.activeElement).toBe(screen.getByRole("img", { name: /./ }).closest("[tabindex]"));
    expect(document.activeElement?.id).toBe("view");
    fireEvent.click(within(nav).getByRole("link", { name: "Skip to the time bar" }));
    expect(document.activeElement).toBe(screen.getByRole("contentinfo", { name: /time/i }));
  });

  it("VN-UI-001: full-window view, top bar, collapsible side panel and bottom time bar", () => {
    render(<App />);
    expect(screen.getByTestId("scene")).toBeTruthy();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Search objects" })).toBeTruthy();
    expect(screen.getByRole("contentinfo", { name: /time/i })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /scale/i })).toBeTruthy();

    const panel = screen.getByRole("complementary", { name: /side panel/i });
    const toggle = screen.getByRole("button", { name: /side panel/i });
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(panel.hidden).toBe(false);
  });

  it("VN-UI-001, T-155: dark theme by default; the theme is a radio group of Dark, Light and High contrast", () => {
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    const group = screen.getByRole("group", { name: "Theme" });
    const radios = within(group).getAllByRole("menuitemradio");
    expect(radios.map((r) => [r.textContent, r.getAttribute("aria-checked")])).toEqual([
      ["Dark", "true"],
      ["Light", "false"],
      ["High contrast", "false"],
    ]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    expect(screen.getByRole("menuitemradio", { name: "Light" }).getAttribute("aria-checked")).toBe("true");
  });

  it("VN-GEN-008: the theme is kept in localStorage only, and Reset clears it", () => {
    const first = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}")).toEqual({ theme: "light" });
    expect(document.cookie).toBe("");
    first.unmount();

    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("light");
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /reset/i }));
    expect(localStorage.getItem(PREFS_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("VN-GEN-008: an unreadable stored preference falls back to the defaults", () => {
    localStorage.setItem(PREFS_KEY, "{not json");
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("VN-UI-004, VN-GEN-006: About shows version, commit, data dates, licences and attributions", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /about/i }));
    const about = screen.getByRole("dialog", { name: /about vastness/i });
    const text = about.textContent ?? "";
    expect(text).toContain(buildInfo.version);
    expect(text).toContain(buildInfo.commit);
    expect(text).toMatch(/Horizons retrieval/);
    expect(text).toMatch(/Leap-second table/);
    expect(text).toMatch(/Bulletin C 72.*known until 2027-06-28/); // VN-EPH-001
    expect(text).toMatch(/Apache-2\.0/);
    expect(text).toMatch(/NASA\/JPL Horizons/);
    const hrefs = [...about.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(expect.arrayContaining(["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.txt"]));
    fireEvent.click(within(about).getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("VN-UI-001, VN-TIM-004: the time bar shows the simulation time in UTC as the frame clock runs", () => {
    viewStore.getState().setTime(parseUtc("2026-11-26T12:00:00Z"));
    viewStore.getState().setRate(1);
    render(<App />);
    const bar = screen.getByRole("contentinfo", { name: /time/i });
    expect(bar.textContent).toContain("2026-11-26 12:00:00 UTC");
    act(() => {
      for (let i = 0; i < 125; i++) viewStore.getState().tick(0.016); // 2 s of frames
    });
    expect(bar.textContent).toContain("2026-11-26 12:00:02 UTC");
    act(() => viewStore.getState().setPaused(true));
    expect(bar.textContent).toContain("Paused");
    act(() => viewStore.getState().setPaused(false));
  });

  it("VN-CAM-002: choosing an object in the list selects it and asks the camera to fly there", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ welcomed: true, openGroups: [...GROUPS] }));
    render(<App />);
    const objects = screen.getByRole("region", { name: "Objects" });
    const group = (name: string) =>
      [...within(objects).getByRole("region", { name }).querySelectorAll("button")].map((b) => b.textContent);
    expect(group("Sun and planets")).toEqual([
      "Sun",
      "Mercury",
      "Venus",
      "Earth",
      "Mars",
      "Jupiter",
      "Saturn",
      "Uranus",
      "Neptune",
    ]);
    // T-114: the Moon and the 20 major moons, from the Sun outwards; T-168: nine small moons with measured shapes
    expect(group("Moons")).toHaveLength(30);
    expect(group("Moons").slice(0, 4)).toEqual(["Moon", "Phobos", "Deimos", "Io"]);
    expect(group("Spacecraft")).toHaveLength(35); // T-085: Cassini, Galileo, Rosetta, Pioneer 10 and 11; T-238: 13 more; T-242: 4
    expect(group("Spent hardware")).toHaveLength(8); // T-244 (VN-CAT-014)
    expect(group("Comets")).toHaveLength(11); // T-107; T-241: 2I/Borisov, 3I/ATLAS
    expect(group("Dwarf planets")).toEqual(["Ceres", "Pluto", "Haumea", "Makemake", "Eris"]); // T-084, from the Sun outwards
    const seq = viewStore.getState().targetSeq;
    const mars = screen.getByRole("button", { name: "Mars" });
    fireEvent.click(mars);
    expect(viewStore.getState().selection).toBe(499);
    expect(viewStore.getState().target).toBe(499);
    expect(viewStore.getState().targetSeq).toBe(seq + 1);
    expect(mars.getAttribute("aria-current")).toBe("true");
  });
  it("VN-CAM-005: the preset views place the camera", () => {
    render(<App />);
    const views = screen.getByRole("region", { name: "Views" });
    const seq = viewStore.getState().cameraSeq;
    fireEvent.click(within(views).getByRole("button", { name: "Whole system" }));
    expect(viewStore.getState().cameraSeq).toBe(seq + 1);
    expect(viewStore.getState().cameraRequest!.target).toBe(10);
    fireEvent.click(within(views).getByRole("button", { name: "Earth and Moon" }));
    expect(viewStore.getState().cameraRequest!.target).toBe(399);
    for (const name of ["Inner planets", "Outer planets", "Heliopause (Voyagers)"]) {
      expect(within(views).getByRole("button", { name })).toBeTruthy();
    }
  });

  it("VN-SCL-001, VN-SCL-002: the scale switch, the note of the factors, and layer switches", () => {
    render(<App />);
    const select = screen.getByRole("combobox", { name: "Scale mode" });
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.change(select, { target: { value: "exaggerated" } });
    expect(viewStore.getState().scale).toBe("exaggerated");
    expect(screen.getByRole("note").textContent).toMatch(/Sun ×40.*×1000.*×300.*Moon's distance ×\d+/);
    fireEvent.change(select, { target: { value: "true" } });
    expect(screen.queryByRole("note")).toBeNull();
    // VN-SCL-001: markers and labels can be turned off so the emptiness shows
    const layers = openLayers();
    for (const name of ["Markers", "Labels"]) {
      const box = within(layers).getByRole("checkbox", { name });
      expect((box as HTMLInputElement).checked).toBe(true);
      fireEvent.click(box);
    }
    expect(viewStore.getState().layers).toMatchObject({ markers: false, labels: false, bodies: true });
    act(() => {
      viewStore.getState().setLayer("markers", true);
      viewStore.getState().setLayer("labels", true);
    });
  });

  it("VN-SCL-007: the light pulse starts now, says how far it has gone, and stops", () => {
    render(<App />);
    openLayers("Sky and quality");
    const region = screen.getByRole("region", { name: "Light pulse" });
    act(() => viewStore.getState().setPaused(true));
    const t0 = viewStore.getState().t;
    fireEvent.click(within(region).getByRole("button", { name: "From the Sun" }));
    expect(viewStore.getState().pulse).toEqual({ origin: 10, t0 });
    expect(region.textContent).toContain("Light from the Sun: 0 m out");
    act(() => viewStore.getState().setTime(t0 + 500));
    expect(region.textContent).toContain("Light from the Sun: 150 million km out after 8.33 minutes.");
    fireEvent.click(within(region).getByRole("button", { name: "Stop" }));
    expect(viewStore.getState().pulse).toBeNull();
    expect(within(region).queryByRole("button", { name: "Stop" })).toBeNull();
  });
});

describe("keyboard shortcuts", () => {
  const press = (key: string, target: Element = document.body) =>
    act(() => {
      fireEvent.keyDown(target, { key });
    });

  it("VN-ACC-001: / focuses search, Space toggles play, N returns to now, F follows the selection", () => {
    render(<App />);
    press("/");
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Search objects" }));
    (document.activeElement as HTMLElement).blur();

    const paused = viewStore.getState().paused;
    press(" ");
    expect(viewStore.getState().paused).toBe(!paused);

    act(() => viewStore.getState().setTime(0));
    press("n");
    expect(Math.abs(viewStore.getState().t)).toBeGreaterThan(1e8);

    act(() => viewStore.getState().select(499));
    const seq = viewStore.getState().targetSeq;
    press("f");
    expect(viewStore.getState().target).toBe(499);
    expect(viewStore.getState().targetSeq).toBe(seq + 1);
  });

  it("VN-ACC-001: ? opens the shortcut help, also from the menu; Escape closes it", () => {
    render(<App />);
    press("?");
    const dialog = screen.getByRole("dialog", { name: /keyboard shortcuts/i });
    expect(within(dialog).getByText("Space")).toBeTruthy();
    press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /keyboard shortcuts/i }));
    expect(screen.getByRole("dialog", { name: /keyboard shortcuts/i })).toBeTruthy();
  });
});

describe("menu button (T-156, D-027)", () => {
  const key = (key: string) =>
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key });
    });

  it("VN-ACC-001: opening the menu focuses its first item; arrows, Home and End move; Escape closes it and returns focus without releasing follow", () => {
    render(<App />);
    act(() => {
      viewStore.getState().select(499);
      viewStore.getState().setTarget(499);
    });
    const button = screen.getByRole("button", { name: /menu/i });
    fireEvent.click(button);
    const items = [...screen.getByRole("menu").querySelectorAll<HTMLElement>("[role^=menuitem]")];
    expect(document.activeElement).toBe(items[0]);
    key("ArrowDown");
    expect(document.activeElement).toBe(items[1]);
    key("ArrowUp");
    key("ArrowUp"); // wraps to the last
    expect(document.activeElement).toBe(items[items.length - 1]);
    key("Home");
    expect(document.activeElement).toBe(items[0]);
    key("End");
    expect(document.activeElement).toBe(items[items.length - 1]);
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => {
      document.activeElement!.dispatchEvent(escape);
    });
    expect(escape.defaultPrevented).toBe(true); // the camera's Controls leave a handled Escape alone
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("VN-ACC-001: ArrowDown on the closed button opens the menu; a click outside closes it", () => {
    render(<App />);
    const button = screen.getByRole("button", { name: /menu/i });
    button.focus();
    key("ArrowDown");
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(document.activeElement).toBe(
      [...screen.getByRole("menu").querySelectorAll<HTMLElement>("[role^=menuitem]")][0],
    );
    act(() => {
      fireEvent.pointerDown(screen.getByTestId("scene"));
    });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("welcome card (T-159)", () => {
  it("VN-UI-006: on first launch a welcome card offers the tour; dismissing it is remembered, Reset shows it again", () => {
    const first = render(<App />);
    const card = screen.getByRole("region", { name: "Welcome to Vastness" });
    expect(within(card).getByRole("button", { name: "Take the tour" })).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Explore on my own" }));
    expect(screen.queryByRole("region", { name: "Welcome to Vastness" })).toBeNull();
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}")).toEqual({ welcomed: true });
    first.unmount();

    render(<App />);
    expect(screen.queryByRole("region", { name: "Welcome to Vastness" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /reset/i }));
    expect(screen.getByRole("region", { name: "Welcome to Vastness" })).toBeTruthy();
  });

  it("VN-UI-006, VN-SCL-006: Take the tour starts the tour and dismisses the card; ✕ dismisses it too", () => {
    const first = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Take the tour" }));
    expect(screen.queryByRole("region", { name: "Welcome to Vastness" })).toBeNull();
    expect(screen.getByRole("button", { name: "How vast is it?" }).getAttribute("aria-pressed")).toBe("true");
    first.unmount();
    localStorage.clear();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Close Welcome to Vastness" }));
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}")).toEqual({ welcomed: true });
  });
});

describe("inspector (T-151)", () => {
  beforeEach(() => {
    viewStore.getState().select(null);
    for (const l of ["spaceweather", "dsn", "hazard"] as const) viewStore.getState().setLayer(l, false);
  });

  it("VN-UI-001: a selection opens the inspector beside the view, named after the object; ✕ closes it, a new selection reopens it", () => {
    render(<App />);
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "Objects" })).getByRole("button", { name: "Mars" }));
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    expect(within(inspector).getByRole("heading", { level: 2 }).textContent).toBe("Mars");
    expect(within(inspector).getByRole("region", { name: "Info" })).toBeTruthy();
    // the info panel left the side panel (VN-UI-001 revision P)
    const side = screen.getByRole("complementary", { name: /side panel/i });
    expect(within(side).queryByRole("region", { name: "Info" })).toBeNull();
    fireEvent.click(within(inspector).getByRole("button", { name: "Close inspector" }));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "Objects" })).getByRole("button", { name: "Jupiter" }));
    expect(screen.getByRole("complementary", { name: "Inspector" })).toBeTruthy();
  });

  it("VN-ACC-001: Escape inside the inspector closes it and is marked handled, so the follow stays", () => {
    render(<App />);
    fireEvent.click(within(screen.getByRole("region", { name: "Objects" })).getByRole("button", { name: "Mars" }));
    const close = screen.getByRole("button", { name: "Close inspector" });
    close.focus();
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => {
      close.dispatchEvent(escape);
    });
    expect(escape.defaultPrevented).toBe(true);
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
  });

  it("VN-UI-001: a data layer adds its tab beside Info and selects it; turning it off removes it", () => {
    render(<App />);
    act(() => viewStore.getState().setLayer("dsn", true));
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    const tabs = within(inspector)
      .getAllByRole("tab")
      .map((t) => t.textContent);
    expect(tabs).toEqual(["Info", "Events", "DSN"]); // T-246: Events is always beside Info
    expect(within(inspector).getByRole("tab", { name: "DSN" }).getAttribute("aria-selected")).toBe("true");
    expect(within(inspector).getByRole("region", { name: "Deep Space Network" })).toBeTruthy();
    act(() => viewStore.getState().setLayer("dsn", false));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
  });
});

describe("layers popover (T-152)", () => {
  it("VN-UI-003, VN-SCL-001: a Layers button opens a dialog: layer switches in four groups, then sky and quality", () => {
    render(<App />);
    const side = screen.getByRole("complementary", { name: /side panel/i });
    for (const gone of ["Layers", "Sky", "Quality", "Light pulse", "Trails"])
      expect(within(side).queryByRole("region", { name: gone })).toBeNull();
    const button = screen.getByRole("button", { name: "Layers" });
    expect(button.closest("header")).toBeTruthy();
    const dialog = openLayers();
    const groups = within(dialog)
      .getAllByRole("group")
      .map((g) => g.querySelector("legend")?.textContent);
    expect(groups).toEqual(["Draw", "Objects", "Surfaces", "Data"]);
    const inGroup = (g: string) =>
      within(within(dialog).getByRole("group", { name: g }))
        .getAllByRole("checkbox")
        .map((c) => c.closest("label")?.textContent?.trim());
    expect(inGroup("Draw")).toContain("Orbits");
    expect(inGroup("Objects")).toContain("Dwarf planets");
    expect(inGroup("Surfaces")).toContain("Surface names");
    expect(inGroup("Data")).toContain("Heliosphere and Oort cloud");
    // the trail range sits with the trails switch
    expect(
      within(within(dialog).getByRole("group", { name: "Draw" })).getByRole("combobox", { name: "Trail range" }),
    ).toBeTruthy();
    // every layer is in exactly one group
    const all = within(dialog).getAllByRole("checkbox").length;
    expect(all).toBe(Object.keys(viewStore.getState().layers).length);

    openLayers("Sky and quality");
    const slider = within(dialog).getByRole("slider", { name: "Star brightness" });
    // sliders show their value
    expect(slider.closest("label")?.querySelector("output")?.textContent).toBe(String(viewStore.getState().sky.stars));
    expect(within(dialog).getByRole("combobox", { name: "Quality" })).toBeTruthy();
    expect(within(dialog).getByRole("region", { name: "Light pulse" })).toBeTruthy();
  });

  it("VN-UI-003: a layer switched in the popover changes the view store; the URL layer state is unchanged in form", () => {
    render(<App />);
    const dialog = openLayers();
    const box = within(dialog).getByRole("checkbox", { name: "Dwarf planets" }) as HTMLInputElement;
    const was = box.checked;
    fireEvent.click(box);
    expect(viewStore.getState().layers.dwarfs).toBe(!was);
    act(() => viewStore.getState().setLayer("dwarfs", was));
  });
});

describe("search (T-156, D-028)", () => {
  it("VN-CAT-003: each query change scrolls the object list into view", () => {
    const scroll = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    try {
      render(<App />);
      fireEvent.change(screen.getByRole("combobox", { name: "Search objects" }), { target: { value: "mars" } });
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(document.getElementById("object-list"));
      fireEvent.change(screen.getByRole("combobox", { name: "Search objects" }), { target: { value: "mar" } });
      expect(scroll).toHaveBeenCalledTimes(2);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });
});

describe("screen readers", () => {
  it("VN-ACC-002: a selection is announced in a polite live region; the view has a text alternative", async () => {
    render(<App />);
    const region = screen.getByRole("status", { name: "Announcements" });
    expect(region.getAttribute("aria-live")).toBe("polite");
    act(() => viewStore.getState().select(null));
    act(() => viewStore.getState().select(499));
    await vi.waitFor(() => expect(region.textContent).toBe("Selected Mars."), { timeout: 3000 });
    const view = screen.getByRole("img", { name: /3D view of the solar system/ });
    expect(view.getAttribute("aria-label")).toContain("Mars selected");
    act(() => viewStore.getState().setFollowing(499));
    await vi.waitFor(() => expect(region.textContent).toBe("Arrived at Mars, following it."), { timeout: 3000 });
    expect(view.getAttribute("aria-label")).toContain("following Mars");
  });
});

describe("themes and text size", () => {
  it("VN-ACC-003: high contrast and large text from the menu, kept in preferences, cleared by Reset", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    const contrast = screen.getByRole("menuitemradio", { name: /high contrast/i });
    expect(contrast.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(contrast);
    expect(document.documentElement.dataset.theme).toBe("contrast");
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /large text/i }));
    expect(document.documentElement.dataset.text).toBe("large");
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}")).toEqual({ theme: "contrast", largeText: true });
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    expect(screen.getByRole("menuitemradio", { name: /high contrast/i }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitem", { name: /reset/i }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.text).toBe("normal");
    expect(localStorage.getItem(PREFS_KEY)).toBeNull();
  });
});

/** T-155: the time zone is in the time picker, behind the time read-out. */
function zoneSelect(): HTMLSelectElement {
  if (!screen.queryByRole("dialog", { name: "Time picker" }))
    fireEvent.click(screen.getByRole("button", { name: /^Change time/ }));
  return screen.getByRole("combobox", { name: "Time zone" }) as HTMLSelectElement;
}

describe("preferences across a reload", () => {
  it("VN-GEN-008, VN-UI-003: time zone and sky settings are remembered and Reset clears them", () => {
    const first = render(<App />);
    fireEvent.change(zoneSelect(), { target: { value: "local" } });
    openLayers("Sky and quality");
    fireEvent.change(screen.getByRole("slider", { name: /star brightness/i }), { target: { value: "0.3" } });
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}")).toEqual({ zone: "local", sky: { stars: 0.3 } });
    first.unmount();
    act(() => viewStore.getState().setSky({ stars: 0.8 })); // a fresh page starts from the defaults

    render(<App />);
    expect(zoneSelect().value).toBe("local");
    expect(viewStore.getState().sky.stars).toBe(0.3);
    fireEvent.click(screen.getByRole("button", { name: /menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /reset/i }));
    expect(zoneSelect().value).toBe("utc");
    expect(viewStore.getState().sky.stars).toBe(0.8);
    expect(localStorage.getItem(PREFS_KEY)).toBeNull();
  });

  it("VN-PRF-003, VN-UI-003: quality is auto (the device's tier) until a tier is chosen, and the choice is kept", () => {
    render(<App />);
    openLayers("Sky and quality");
    const q = screen.getByRole("combobox", { name: "Quality" });
    expect(q).toHaveProperty("value", "auto");
    expect(within(q).getByRole("option", { name: "Auto (High)" })).toBeTruthy();
    expect(viewStore.getState().quality).toBe("high");
    fireEvent.change(q, { target: { value: "low" } });
    expect(viewStore.getState().quality).toBe("low");
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}")).toEqual({ quality: "low" });
  });

  it("VN-SCL-006: the top bar opens the How vast is it? tour, and Skip closes it", () => {
    render(<App />);
    const open = screen.getByRole("button", { name: "How vast is it?" });
    fireEvent.click(open);
    expect(open.getAttribute("aria-pressed")).toBe("true");
    const tour = screen.getByRole("dialog", { name: /how vast is it/i });
    expect(within(tour).getByText(/1 of \d/)).toBeTruthy();
    fireEvent.click(within(tour).getByRole("button", { name: /skip/i }));
    expect(screen.queryByRole("dialog", { name: /how vast is it/i })).toBeNull();
    expect(open.getAttribute("aria-pressed")).toBe("false");
  });
});
