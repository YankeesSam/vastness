import { describe, expect, it } from "vitest";
import { backfill, dataKey, route, staleKeys, type SwConfig } from "./strategy";

const config: SwConfig = {
  version: "abc123",
  shell: ["./", "index.html", "assets/index-BYOJv4bd.js", "assets/index-hT_8S4Tk.css", "manifest.webmanifest"],
  data: { "ephem/index.json": "11aa", "ephem/399/2026-01-01T0000.bin": "22bb", "models/jwst.glb": "33cc" },
};

describe("service worker strategy (VN-WEB-003)", () => {
  it("VN-WEB-003: page loads go network first with the cached shell as fallback", () => {
    expect(route("", "navigate", config)).toBe("navigate");
    expect(route("index.html", "navigate", config)).toBe("navigate");
  });

  it("VN-WEB-003: the build's hashed bundle files are served from the shell cache", () => {
    expect(route("assets/index-BYOJv4bd.js", "script", config)).toBe("shell");
    expect(route("manifest.webmanifest", "manifest", config)).toBe("shell");
  });

  it("VN-WEB-003: ephemeris chunks and other data files are cached by content hash", () => {
    expect(route("ephem/399/2026-01-01T0000.bin", "", config)).toBe("data");
    expect(route("models/jwst.glb", "", config)).toBe("data");
    expect(dataKey("ephem/399/2026-01-01T0000.bin", config)).toBe("ephem/399/2026-01-01T0000.bin?v=22bb");
    expect(dataKey("not/listed.bin", config)).toBeNull();
  });

  it("VN-WEB-003: anything else (build.json, unknown files) goes to the network, the cache only as fallback", () => {
    expect(route("build.json", "", config)).toBe("network");
    expect(route("assets/other.js", "script", config)).toBe("network");
  });

  it("VN-WEB-003: a cached data file whose content changed in a new build is stale; the rest survive", () => {
    const keys = [
      "ephem/399/2026-01-01T0000.bin?v=22bb", // same content: kept
      "ephem/index.json?v=0000", // changed: stale
      "models/gone.glb?v=44dd", // no longer published: stale
      "models/jwst.glb?v=33cc",
    ];
    expect(staleKeys(keys, config)).toEqual(["ephem/index.json?v=0000", "models/gone.glb?v=44dd"]);
  });

  it("VN-WEB-003: files the page loaded before the worker took control are cached afterwards (data files only)", () => {
    const scope = "https://example.org/vastness/";
    expect(
      backfill(
        [
          "https://example.org/vastness/ephem/index.json",
          "https://example.org/vastness/models/jwst.glb?x=1", // query ignored
          "https://example.org/vastness/assets/index-BYOJv4bd.js", // shell: precached already
          "https://example.org/other/ephem/index.json", // outside the scope
          "https://elsewhere.org/vastness/models/jwst.glb", // another origin
          "https://example.org/vastness/ephem/index.json", // duplicate
          "not a url",
        ],
        scope,
        config,
      ),
    ).toEqual([
      { url: "https://example.org/vastness/ephem/index.json", key: "ephem/index.json?v=11aa" },
      { url: "https://example.org/vastness/models/jwst.glb", key: "models/jwst.glb?v=33cc" },
    ]);
  });
});
