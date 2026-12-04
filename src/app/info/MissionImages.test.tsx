import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { creditText, missionImages, MissionImages } from "./MissionImages";

afterEach(cleanup);

describe("mission images in a spacecraft's panel (T-123)", () => {
  it("VN-EXT-021: Voyager 1 ships its chosen images, each with NASA ID, title and credit; Rosetta has none", () => {
    const v = missionImages(-31);
    expect(v.map((i) => i.nasaId)).toEqual(["PIA21746", "PIA00452", "PIA04927"]);
    for (const i of v) {
      expect(i.title).toMatch(/\S/);
      expect(i.credit).toMatch(/NASA/);
    }
    expect(missionImages(-226)).toEqual([]);
    expect(creditText(v[0]!)).toBe(`NASA/JPL-Caltech/KSC · ${v[0]!.date} · NASA ID PIA21746`);
  });

  it("VN-EXT-021: shows one image with its caption and steps through the rest", () => {
    render(<MissionImages craft={-31} />);
    const fig = document.querySelector("[data-images]")!;
    expect(fig.getAttribute("data-image")).toBe("PIA21746");
    expect(screen.getByRole("img").getAttribute("src")).toBe("images/PIA21746.jpg");
    expect(screen.getByRole("img").getAttribute("alt")).toBe("Voyager 1 Launch");
    expect(fig.textContent).toMatch(/NASA ID PIA21746/);
    expect(fig.textContent).toMatch(/1 of 3/);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(fig.getAttribute("data-image")).toBe("PIA00452");
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(fig.getAttribute("data-image")).toBe("PIA04927");
  });

  it("VN-EXT-021: a craft with one image has no stepping, one with none renders nothing", () => {
    render(<MissionImages craft={-96} />);
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    const { container } = render(<MissionImages craft={-226} />);
    expect(container.innerHTML).toBe("");
  });
});
