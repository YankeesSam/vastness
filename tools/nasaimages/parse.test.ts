import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import catalog from "../../data/catalog.json";
import {
  assetUrl,
  creditFor,
  displayTitle,
  fileName,
  fitSize,
  LIBRARY_CREDIT,
  MAX_IMAGE_BYTES,
  MAX_SIDE,
  MAX_TOTAL_BYTES,
  MIN_IMAGE_BYTES,
  parseSearch,
  pickAsset,
  rightsProblem,
  searchUrl,
  verifyImage,
  type ImageMeta,
  type ImagesManifest,
} from "./parse.ts";
import { EXCLUDE_REASON, EXCLUDED, WANTED } from "./wanted.ts";
import landings from "../../data/landings.json";
import { parseRawFeed, pickRaw, RAW_ROVERS, rawFeedUrl, rawTitle } from "./raw.ts";

const root = new URL("../../", import.meta.url);
const fixture = (f: string): unknown => JSON.parse(readFileSync(new URL(`testdata/nasaimages/${f}`, root), "utf8"));

const meta = (o: Partial<ImageMeta> = {}): ImageMeta => ({
  nasaId: "PIA00001",
  title: "A title",
  description: "",
  date: "2000-01-01",
  center: "JPL",
  photographer: null,
  secondaryCreator: null,
  ...o,
});

describe("NASA Image and Video Library", () => {
  it("VN-EXT-021: reads one item's NASA ID, title, date, centre and creators from a recorded search answer", () => {
    expect(searchUrl("ARC-1972-AC72-2135")).toBe("https://images-api.nasa.gov/search?nasa_id=ARC-1972-AC72-2135");
    const m = parseSearch(fixture("search-ARC-1972-AC72-2135.json"), "ARC-1972-AC72-2135");
    expect(m).toMatchObject({ nasaId: "ARC-1972-AC72-2135", title: "ARC-1972-AC72-2135", date: "1972-02-26" });
    expect(m.center).toBe("ARC");
    expect(m.description).toMatch(/^PIONEER F \(PIONEER-10\) SPACECRAFT AT CAPE KENNEDY/);
    expect(() => parseSearch(fixture("search-ARC-1972-AC72-2135.json"), "PIA00001")).toThrow(/0 items/);
    expect(() => parseSearch({}, "x")).toThrow(/not a search answer/);
  });

  it("VN-EXT-021: an image or video that is not an image is refused", () => {
    const j = {
      collection: {
        items: [{ data: [{ nasa_id: "v1", media_type: "video", title: "t", date_created: "2001-01-01T00:00:00Z" }] }],
      },
    };
    expect(() => parseSearch(j, "v1")).toThrow(/video/);
  });

  it("VN-EXT-021: takes the ~medium JPEG from a recorded asset answer, over https", () => {
    expect(assetUrl("ARC-1972-AC72-2135")).toBe("https://images-api.nasa.gov/asset/ARC-1972-AC72-2135");
    expect(pickAsset(fixture("asset-ARC-1972-AC72-2135.json"), "ARC-1972-AC72-2135")).toBe(
      "https://images-assets.nasa.gov/image/ARC-1972-AC72-2135/ARC-1972-AC72-2135~medium.jpg",
    );
    const noMedium = { collection: { items: [{ href: "http://a/x~thumb.jpg" }, { href: "http://a/x~orig.jpg" }] } };
    expect(pickAsset(noMedium, "x")).toBe("https://a/x~orig.jpg");
    expect(() => pickAsset({ collection: { items: [{ href: "http://a/x~orig.tif" }] } }, "x")).toThrow(/no JPEG/);
  });

  it("VN-EXT-021: credit is the photographer, else the secondary creator, else NASA and its centre", () => {
    expect(creditFor(meta({ photographer: "NASA/Bill Ingalls", secondaryCreator: "x" }))).toBe("NASA/Bill Ingalls");
    expect(creditFor(meta({ secondaryCreator: "NASA/JPL-Caltech" }))).toBe("NASA/JPL-Caltech");
    expect(creditFor(meta())).toBe("NASA/JPL");
    expect(creditFor(meta({ center: null }))).toBe("NASA");
  });

  it("VN-EXT-021: items marked with another's copyright or a CC licence do not ship (recorded ESA Rosetta item)", () => {
    const esa = parseSearch(fixture("search-PIA18429.json"), "PIA18429");
    expect(rightsProblem(esa)).toMatch(/credit states other rights/);
    expect(rightsProblem(meta({ secondaryCreator: "Image processing by A. Person © CC BY" }))).toMatch(/©/);
    expect(rightsProblem(meta({ description: "Licensed under Creative Commons" }))).toMatch(/description/);
    expect(rightsProblem(meta({ secondaryCreator: "NASA/JPL-Caltech" }))).toBeNull();
  });

  it("VN-EXT-021: a title that is only the NASA ID needs a written one", () => {
    expect(displayTitle(meta())).toBe("A title");
    expect(displayTitle(meta(), "Mine")).toBe("Mine");
    expect(() => displayTitle(meta({ title: "PIA00001" }))).toThrow(/wanted\.ts/);
  });

  it("VN-EXT-021: shrinks the longest side to MAX_SIDE, never enlarges, and names files safely", () => {
    expect(fitSize(1920, 1080)).toEqual({ width: MAX_SIDE, height: 270 });
    expect(fitSize(1000, 2000)).toEqual({ width: 240, height: MAX_SIDE });
    expect(fitSize(300, 200)).toEqual({ width: 300, height: 200 });
    expect(fileName("nasa goddard (2)")).toBe("nasa_goddard__2_.jpg");
  });

  it("VN-EXT-021: an image is checked for hash, byte size and pixel size", () => {
    const b = new Uint8Array(MIN_IMAGE_BYTES);
    b.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x0e, 0x01, 0xe0]); // 480 x 270
    const e = {
      nasaId: "x",
      title: "",
      credit: "",
      date: "",
      file: "x.jpg",
      width: 480,
      height: 270,
      sha256: "0",
      bytes: b.length,
    };
    expect(verifyImage(e, b).join()).toMatch(/sha256/);
    expect(verifyImage(e, b).join()).not.toMatch(/expected 480x270|outside/);
    expect(verifyImage({ ...e, width: 200 }, b).join()).toMatch(/expected 200x270/);
    expect(verifyImage(e, new Uint8Array(MIN_IMAGE_BYTES)).join()).toMatch(/not a JPEG/);
  });

  it("VN-EXT-021, VN-EXT-030: every chosen ID belongs to a catalogue spacecraft, natural body (T-211) or landing site, chosen once", () => {
    // T-262 (VN-EXT-036): satellites and hardware too
    const natural = new Set([
      "spacecraft",
      "satellite",
      "hardware",
      "star",
      "planet",
      "moon",
      "dwarf",
      "asteroid",
      "comet",
    ]);
    const craft = new Set([
      ...catalog.objects.filter((o) => natural.has(o.type)).map((o) => o.id),
      ...landings.sites.map((s) => s.id),
    ]);
    const ids = Object.values(WANTED).flatMap((w) => w.map((x) => x.id));
    for (const k of Object.keys(WANTED)) expect(craft.has(Number(k))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("VN-EXT-036: every spacecraft, satellite, hardware and landing site has images or a stated reason, never both", () => {
    const made = new Set(["spacecraft", "satellite", "hardware"]);
    const all = [
      ...catalog.objects.filter((o) => made.has(o.type)).map((o) => ({ id: o.id, name: o.name })),
      ...landings.sites.map((s) => ({ id: s.id, name: s.name })),
    ];
    const missing = all.filter((o) => !(o.id in WANTED) && !(o.id in EXCLUDED)).map((o) => o.name);
    expect(missing).toEqual([]);
    const both = all.filter((o) => o.id in WANTED && o.id in EXCLUDED).map((o) => o.name);
    expect(both).toEqual([]);
    const ids = new Set(all.map((o) => o.id));
    for (const k of Object.keys(EXCLUDED)) expect(ids.has(Number(k))).toBe(true);
    for (const r of Object.values(EXCLUDED)) expect(EXCLUDE_REASON[r]).toMatch(/\S/);
    // the left-out are listed by name, with the reason, in docs/DATA_SOURCES.md
    const doc = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    const left = all.filter((o) => o.id in EXCLUDED).map((o) => o.name);
    expect(left.filter((n) => !doc.includes(n))).toEqual([]);
  });

  it("VN-DOC-002, VN-EXT-021: public/images matches data/images.json, the chosen IDs, and the budget", () => {
    if (!existsSync(new URL("data/images.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/images.json", root), "utf8")) as ImagesManifest;
    const all = Object.values(m.craft).flat();
    expect(readdirSync(new URL("public/images/", root)).sort()).toEqual(all.map((i) => i.file).sort());
    for (const [k, w] of Object.entries(WANTED))
      expect(m.craft[k]!.filter((i) => !i.raw).map((i) => i.nasaId)).toEqual(w.map((x) => x.id));
    // VN-EXT-030: the operating rovers' raw images follow, with their sol
    for (const k of Object.keys(RAW_ROVERS)) {
      const raw = m.craft[k]!.filter((i) => i.raw);
      expect(raw.length).toBeGreaterThan(0);
      for (const i of raw) expect(i.sol).toBeGreaterThan(0);
    }
    let total = 0;
    for (const e of all) {
      expect(verifyImage(e, new Uint8Array(readFileSync(new URL(`public/images/${e.file}`, root))))).toEqual([]);
      expect(e.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
      expect(e.title).not.toBe(e.nasaId);
      expect(e.credit).toMatch(/\S/);
      total += e.bytes;
    }
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
    expect(m.maxSide).toBe(MAX_SIDE);
    expect(m.credit).toBe(LIBRARY_CREDIT);
  });

  it("VN-EXT-030: reads a recorded Curiosity raw-image feed and picks full-frame wide views, newest sol first", () => {
    expect(rawFeedUrl("msl")).toMatch(/^https:\/\/mars\.nasa\.gov\/api\/v1\/raw_image_items\/.*msl:mission/);
    const items = parseRawFeed("msl", fixture("raw-msl.json"));
    expect(items).toHaveLength(8);
    expect(items[0]).toMatchObject({ instrument: "MAHLI", full: false, credit: "NASA/JPL-Caltech/MSSS", sol: 5093 });
    const pick = pickRaw("msl", items);
    // thumbnails, subframes and ChemCam close-ups are left out
    expect(pick.map((i) => i.imageId)).toEqual([
      "NLB_849625291EDR_F1270468NCAM00354M_",
      "NLB_849625322EDR_F1270468NCAM00354M_",
    ]);
    expect(pick[0]).toMatchObject({ date: "2026-12-04", credit: "NASA/JPL-Caltech" });
    expect(pick[0]!.url).toMatch(/^https:.*\.JPG$/);
    expect(rawTitle(pick[0]!)).toBe("Sol 5093, Navigation Camera (left)");
    expect(() => parseRawFeed("msl", {})).toThrow(/no items/);
  });

  it("VN-EXT-030: reads a recorded Perseverance raw-image feed, one image per camera first, with the feed's credit", () => {
    const items = parseRawFeed("mars2020", fixture("raw-m2020.json"));
    const pick = pickRaw("mars2020", items);
    expect(pick.map((i) => i.instrument)).toEqual(["FRONT_HAZCAM_LEFT_A", "FRONT_HAZCAM_RIGHT_A"]);
    expect(pick[0]).toMatchObject({ sol: 2057, date: "2026-12-03", credit: "NASA/JPL-Caltech" });
    expect(pick[0]!.url).toMatch(/_1200\.jpg$/);
    expect(pickRaw("mars2020", [])).toEqual([]);
    expect(() => parseRawFeed("mars2020", { items: [] })).toThrow(/no images/);
  });
});
