import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRESETS, presetCamera } from "../src/core/camera/presets";
import { decodeFragment } from "../src/core/share/fragment";
import { OG_HEIGHT, OG_WIDTH, SITE_URL, indexTags, presetFragment, presetPage } from "../src/core/share/og";

// T-081 (VN-WEB-005): Open Graph and Twitter card metadata, and a static preview image per preset view. Crawlers run
// no script and never see a fragment, so each preset has a small page of its own (p/<id>.html) carrying its card and
// sending the visitor on into the app at that view.

const site = "https://example.org/vastness/";

/** The content of `<meta property|name="key">` in an HTML string. */
function meta(html: string, key: string): string | undefined {
  const m = html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`));
  return m?.[1];
}

describe("social preview (T-081)", () => {
  it("VN-WEB-005: the app page carries Open Graph and Twitter card tags with the whole-system image", () => {
    const html = indexTags(site);
    expect(meta(html, "og:type")).toBe("website");
    expect(meta(html, "og:title")).toBe("Vastness");
    expect(meta(html, "og:url")).toBe(site);
    expect(meta(html, "og:image")).toBe(`${site}og/system.png`);
    expect(meta(html, "og:image:width")).toBe(String(OG_WIDTH));
    expect(meta(html, "og:image:height")).toBe(String(OG_HEIGHT));
    expect(meta(html, "og:description")).toMatch(/Horizons/);
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(meta(html, "twitter:image")).toBe(`${site}og/system.png`);
    expect(SITE_URL).toBe("https://yankeessam.github.io/vastness/");
  });

  it("VN-WEB-005: each preset has a page with its own card that opens the app at that preset", () => {
    for (const p of PRESETS) {
      const html = presetPage(p.id, site);
      expect(meta(html, "og:title")).toBe(`${p.name} - Vastness`);
      expect(meta(html, "og:url")).toBe(`${site}p/${p.id}.html`);
      expect(meta(html, "og:image")).toBe(`${site}og/${p.id}.png`);
      expect(meta(html, "twitter:card")).toBe("summary_large_image");
      // The refresh and the link go to the app with the preset's camera in the fragment.
      const target = `../#${presetFragment(p.id)}`;
      expect(html).toContain(`<meta http-equiv="refresh" content="0; url=${target}" />`);
      expect(html).toContain(`<a href="${target}">`);
      const cam = decodeFragment(presetFragment(p.id), () => true).cam!;
      const want = presetCamera(p.id);
      expect(cam.target).toBe(want.target);
      expect(cam.distanceKm / want.distanceKm).toBeCloseTo(1, 6);
      expect(cam.azimuth).toBeCloseTo(want.azimuth, 6);
      expect(cam.elevation).toBeCloseTo(want.elevation, 6);
      // No script on the page, so the strict policy holds there too (VN-GEN-009).
      expect(html).not.toMatch(/<script/i);
      expect(html).toContain('http-equiv="Content-Security-Policy"');
    }
  });

  it("VN-WEB-005: text from the catalogue is escaped in attributes", () => {
    expect(indexTags('https://example.org/a"b/')).toContain("https://example.org/a&quot;b/og/system.png");
  });

  it("VN-WEB-005: a preview image per preset, 1200 x 630 PNG", () => {
    for (const p of PRESETS) {
      const png = readFileSync(new URL(`../public/og/${p.id}.png`, import.meta.url));
      expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(OG_WIDTH);
      expect(png.readUInt32BE(20)).toBe(OG_HEIGHT);
    }
  });
});
