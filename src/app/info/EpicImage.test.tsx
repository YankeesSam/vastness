import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { parseUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import { captureText, EPIC_IMAGES, epicAt, EpicImage, gapText } from "./EpicImage";

afterEach(cleanup);

const at = (iso: string) => parseUtc(iso.replace(/Z$/, ""));

describe("EPIC image in Earth's panel (T-119)", () => {
  it("VN-EXT-017: picks the shipped image nearest the simulation time", () => {
    expect(EPIC_IMAGES.length).toBeGreaterThan(100);
    const k = 50;
    const img = EPIC_IMAGES[k]!;
    expect(epicAt(img.t + 3600)).toBe(k);
    expect(epicAt(img.t - 3600)).toBe(k);
    // halfway to the next image belongs to the nearer one
    const next = EPIC_IMAGES[k + 1]!;
    expect(epicAt(img.t + (next.t - img.t) * 0.4)).toBe(k);
    expect(epicAt(img.t + (next.t - img.t) * 0.6)).toBe(k + 1);
    // before the first and after the last: the ends
    expect(epicAt(at("2000-01-01T00:00:00Z"))).toBe(0);
    expect(epicAt(at("2040-01-01T00:00:00Z"))).toBe(EPIC_IMAGES.length - 1);
  });

  it("VN-EXT-017: says the capture time in UTC and how far it is from the time shown", () => {
    expect(captureText("2024-05-10T13:05:38Z")).toBe("2024-05-10 13:05 UTC");
    const t = at("2024-05-10T13:05:38Z");
    expect(gapText(t, t + 3600)).toBe("");
    expect(gapText(t, t + 1.2 * 86400)).toBe("1 day before the time shown");
    expect(gapText(t, t + 10 * 86400)).toBe("10 days before the time shown");
    expect(gapText(t, t - 90 * 86400)).toBe("3 months after the time shown");
    expect(gapText(t, t + 3 * 365.25 * 86400)).toBe("3 years before the time shown");
  });

  it("VN-EXT-017: renders the nearest image with its capture time and the EPIC credit", () => {
    const img = EPIC_IMAGES[20]!;
    act(() => viewStore.setState({ t: img.t + 2 * 86400 }));
    render(<EpicImage />);
    const el = screen.getByRole("img");
    expect(el.getAttribute("src")).toBe(img.file);
    expect(el.getAttribute("alt")).toContain(captureText(img.time));
    const fig = el.closest("figure")!;
    expect(fig.getAttribute("data-epic")).toBe(img.time);
    expect(fig.textContent).toContain(`${captureText(img.time)}, 2 days before the time shown`);
    expect(fig.textContent).toContain("NASA EPIC Team");
  });
});
