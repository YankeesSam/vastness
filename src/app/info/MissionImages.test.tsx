import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { creditText, missionImages, MissionImages, sourceText } from "./MissionImages";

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

  it("VN-EXT-036: the sweep gives satellites, hardware and more landing sites their images", () => {
    expect(missionImages(-125544).map((i) => i.nasaId)).toEqual(["iss072e316172"]); // ISS
    expect(missionImages(-399101).map((i) => i.nasaId)).toEqual(["as10-34-5112"]); // Snoopy
    expect(missionImages(8000012).map((i) => i.nasaId)).toEqual(["PIA02976", "PIA12910"]); // Surveyor 1
    expect(missionImages(8000029)).toEqual([]); // Chang'e 3: CNSA asks for written permission
  });

  it("VN-EXT-030: a landing site shows its library images, and an operating rover its raw images with sol and date", () => {
    const apollo11 = missionImages(8000018);
    expect(apollo11.map((i) => i.nasaId)).toEqual(["as11-40-5902", "as11-40-5863"]);
    const curiosity = missionImages(8000044);
    const raw = curiosity.filter((i) => i.raw);
    expect(raw.length).toBeGreaterThan(0);
    expect(curiosity.findIndex((i) => i.raw)).toBe(curiosity.length - raw.length); // library images first
    const r = raw[0]!;
    expect(creditText(r)).toBe(`${r.credit} · sol ${r.sol}, ${r.date} · raw image ${r.nasaId}`);
    expect(sourceText(r)).toMatch(/raw, unprocessed image/);
    expect(sourceText(apollo11[0]!)).toBe("From the NASA Image and Video Library.");
  });
});
