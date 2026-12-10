import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { barsPath, BeltPanel } from "./BeltPanel";

// T-231 (VN-INF-020): a made-up belt, 20 objects in every 0.01 AU bin from 2.0 to 3.6 AU except within 0.02 AU of
// the 3:1 resonance (2.50 AU), plus one beyond the range.

const a: number[] = [];
for (let i = 0; i < 160; i++) {
  const mid = 2.005 + i * 0.01;
  if (Math.abs(mid - 2.5013) < 0.02) continue;
  for (let k = 0; k < 20; k++) a.push(mid);
}
a.push(4.0);

afterEach(cleanup);

describe("asteroid belt panel (VN-INF-020)", () => {
  it("VN-INF-020: one bar per filled bin", () => {
    expect(barsPath(new Uint32Array([1, 0, 2]), 2).match(/M/g)!.length).toBe(2);
  });

  it("VN-INF-020: the histogram with the five resonances marked and the gaps described", async () => {
    render(<BeltPanel load={() => Promise.resolve(a)} />);
    const img = await screen.findByRole("img", { name: /Asteroids by semi-major axis/ });
    expect([...img.querySelectorAll("[data-resonance]")].map((g) => g.getAttribute("data-resonance"))).toEqual([
      "4:1",
      "3:1",
      "5:2",
      "7:3",
      "2:1",
    ]);
    const gaps = screen.getByRole("list", { name: "Kirkwood gaps" });
    expect(gaps.textContent).toContain(
      "3:1 at 2.50 AU: 3 orbits for every one of Jupiter's; the emptiest bin near it holds 0%",
    );
    expect(gaps.textContent).toContain(
      "5:2 at 2.82 AU: 5 orbits for every 2 of Jupiter's; the emptiest bin near it holds 100%",
    );
    expect(img.closest("figure")!.textContent).toContain("3,120 of the 3,121 small bodies");
  });

  it("VN-INF-020: says so when the file cannot be loaded", async () => {
    render(<BeltPanel load={() => Promise.reject(new Error("offline"))} />);
    expect(await screen.findByText("The small bodies could not be loaded.")).toBeTruthy();
  });
});
