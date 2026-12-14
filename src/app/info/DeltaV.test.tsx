import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DeltaV } from "./DeltaV";

// T-292 (VN-INF-025): the delta-v chart in the Sun's panel.

afterEach(cleanup);

describe("DeltaV", () => {
  it("VN-INF-025: a row per destination with its burns written out; escape 12.3 and the Sun 26.9 km/s", () => {
    render(<DeltaV />);
    const list = screen.getByRole("list", { name: "Delta-v from Earth's orbit" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(list.querySelector('[data-deltav="499"]')!.textContent).toBe("Mars2.9 + 2.6 = 5.6 km/s");
    expect(list.querySelector('[data-deltav="escape"]')!.textContent).toContain("12.3 km/s");
    expect(list.querySelector('[data-deltav="sun"]')!.textContent).toContain("26.9 km/s");
    expect(screen.getByText(/seven Venus flybys/)).toBeTruthy(); // Parker shed its speed at Venus
  });
});
