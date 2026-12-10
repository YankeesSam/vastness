import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { formatFact, scientific } from "../../core/bodyfacts";
import { BodyFacts, bodyFacts } from "./BodyFacts";

// T-209 (VN-INF-007): the facts sheet from data/bodyfacts.json.

afterEach(cleanup);

describe("body facts", () => {
  it("every natural body in the catalog but the newest comet has facts", () => {
    for (const id of [10, 199, 299, 399, 301, 499, 599, 699, 799, 899, 999, 501, 606, 901, 20000001, 20101955, 1000036])
      expect(bodyFacts(id).length, String(id)).toBeGreaterThan(0);
    expect(bodyFacts(-82)).toEqual([]);
  });

  it("the values are worded with their units", () => {
    expect(scientific(3.3e23)).toBe("3.30 × 10²³");
    expect(scientific(9.9e12)).toBe("9.90 × 10¹²");
    expect(formatFact({ k: "radius", v: 2439.5, src: "x" })).toBe("2,439.5 km");
    expect(formatFact({ k: "rotation", v: -5832.5, src: "x" })).toBe("243 days (retrograde)");
    expect(formatFact({ k: "rotation", v: 9.9, src: "x" })).toBe("9.9 h");
    expect(formatFact({ k: "period", v: 88, src: "x" })).toBe("88 days");
    expect(formatFact({ k: "period", v: 10747, src: "x" })).toBe("29.42 years");
    expect(formatFact({ k: "escape", v: 0.000883, src: "x" })).toBe("0.883 m/s");
    expect(formatFact({ k: "pressure", v: 0, src: "x" })).toBe("none (trace)");
    expect(formatFact({ k: "temperature", v: -225, src: "x" })).toBe("-225 °C");
  });

  it("Mercury's sheet names NSSDCA and its read date; Io's marks the values computed from GM", () => {
    render(<BodyFacts id={199} name="Mercury" />);
    const dl = screen.getByLabelText("Facts about Mercury");
    expect(dl.textContent).toContain("Mean radius2,439.5 km");
    expect(dl.textContent).toContain("Mass3.30 × 10²³ kg");
    expect(dl.textContent).toContain("Length of day175.9 days");
    expect(screen.getByRole("link", { name: "NASA NSSDCA Planetary Fact Sheet" }).getAttribute("rel")).toBe(
      "noopener noreferrer",
    );
    expect(screen.getByText(/, read 20\d\d-\d\d-\d\d\./)).toBeTruthy();
    cleanup();
    render(<BodyFacts id={501} name="Io" />);
    expect(screen.getByLabelText("Facts about Io").textContent).toContain("Surface gravity1.8 m/s² *");
    expect(screen.getByText(/computed from the measured GM/)).toBeTruthy();
  });

  it("nothing for a body without facts", () => {
    const { container } = render(<BodyFacts id={1003913} name="Tsuchinshan-ATLAS" />);
    expect(container.textContent).toBe("");
  });
});
