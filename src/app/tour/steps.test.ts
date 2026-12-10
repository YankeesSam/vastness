import { describe, expect, it } from "vitest";
import SOURCE from "../../../docs/content/tour.md?raw";
import { fillText, parseTourText } from "./content";
import { TOUR_STEPS, tourSteps } from "./steps";

const FACTS = { proximaLy: 4.2465, alphaLy: 4.3441, voyagerKmS: 16.99, parkerKmS: 191.2, parkerAt: 0 };

describe("tour content (T-060)", () => {
  it("VN-SCL-006: docs/content/tour.md parses into one title and text per step id", () => {
    const text = parseTourText("# T\n\nintro\n\n## a\n\n### Title A\n\nLine one\nline two.\n\n## b\n\nNo title.\n");
    expect(text.get("a")).toEqual({ title: "Title A", body: "Line one line two." });
    expect(text.get("b")).toEqual({ title: "", body: "No title." });
    expect(() => parseTourText("## a\n\n### A\n\nx\n\n## a\n\n### A\n\ny\n")).toThrow(/twice/);
  });

  it("VN-SCL-006: placeholders are filled, and an unknown or unfilled brace is an error", () => {
    expect(fillText("About {x} out.", { x: "120 AU" })).toBe("About 120 AU out.");
    expect(() => fillText("About {y} out.", { x: "1" })).toThrow(/\{y\}/);
    expect(() => fillText("Stray } brace", {})).toThrow(/brace/);
  });

  it("VN-SCL-006: every shipped step takes its title and text from tour.md, every section is used, no brace is left", () => {
    const text = parseTourText(SOURCE);
    const ids = TOUR_STEPS.map((s) => s.id);
    expect([...text.keys()].sort()).toEqual([...ids, "proxima-compare"].sort());
    for (const step of [...TOUR_STEPS, ...tourSteps(FACTS)]) {
      expect(step.title).toBe(text.get(step.id)!.title);
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body).not.toMatch(/[{}]/);
    }
    expect(text.get("proxima-compare")!.title).toBe("");
  });

  it("VN-SCL-006: the comparison joins the nearest-star step once the speeds are known", () => {
    const before = TOUR_STEPS.find((s) => s.id === "proxima")!.body;
    const after = tourSteps(FACTS).find((s) => s.id === "proxima")!.body;
    expect(before).toBe(
      "Proxima Centauri, a small red star, is 4.25 light-years away: its light takes 4.25 years to reach us.",
    );
    expect(after.startsWith(`${before} Voyager 1, moving out at 17.0 km/s, would need about 75,000 years.`)).toBe(true);
    expect(after).toContain(
      "at its record 191 km/s, reached close to the Sun in December 2024, would need about 6,700 years.",
    );
  });
});
