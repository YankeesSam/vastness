import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "../../data/nightlights.json";
import { verify } from "./fetch.ts";
import { brightestNear, checkAnchors, HEIGHT, maskLights, nightMask, WIDTH } from "./night.ts";

// T-257 (VN-SCN-018): Earth's night-lights map from NASA Black Marble 2016.

describe("night lights", () => {
  it("VN-SCN-018: the mask keeps warm and white city light and drops the moonlit blue land, ice and ocean", () => {
    expect(nightMask(255, 255, 255)).toBe(1); // saturated core
    expect(nightMask(250, 210, 140)).toBeGreaterThan(0.99); // sodium-lit city
    expect(nightMask(60, 62, 100)).toBe(0); // Antarctic ice under moonlight
    expect(nightMask(45, 40, 70)).toBe(0); // Sahara, purple-blue
    expect(nightMask(10, 10, 25)).toBe(0); // ocean
    expect(nightMask(70, 55, 40)).toBeGreaterThan(0.5); // a dim town, still warm
  });

  it("VN-SCN-018: the landmark check finds lit cities and dark ocean (and fails a blank map)", () => {
    const blank = new Uint8Array(3 * WIDTH * HEIGHT);
    expect(checkAnchors(blank, WIDTH, HEIGHT).filter((p) => p.includes("expected lit"))).toHaveLength(4);
    const rgba = new Uint8Array(4 * 8).fill(255);
    expect([...maskLights(rgba).slice(0, 3)]).toEqual([255, 255, 255]);
    // longitude east from -180 at the left edge: Tokyo is in the right half, New York in the left
    const one = new Uint8Array(3 * 360 * 180);
    one[3 * (54 * 360 + 319)] = 200; // 35.5 N, 139.5 E
    expect(brightestNear(one, 360, 180, 35.68, 139.69, 1)).toBe(200);
    expect(brightestNear(one, 360, 180, 40.71, -74.0, 1)).toBe(0);
  });

  it("VN-SCN-018: the shipped map matches its manifest and passes the landmark check's file entry", () => {
    const bytes = readFileSync(new URL("../../public/textures/earth-night.jpg", import.meta.url));
    expect(verify(manifest, new Uint8Array(bytes))).toEqual([]);
    expect(manifest.licence).toMatch(/public domain/);
  });
});
