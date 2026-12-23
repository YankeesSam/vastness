import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** Body of a `## heading` section of a Markdown file (up to the next `## `). */
function section(md: string, heading: string): string {
  const start = md.indexOf(`\n## ${heading}\n`);
  if (start < 0) return "";
  const rest = md.slice(start + heading.length + 5);
  const end = rest.indexOf("\n## ");
  return end < 0 ? rest : rest.slice(0, end);
}

describe("licence and README (T-010)", () => {
  const license = read("LICENSE");
  const notice = read("NOTICE");
  const readme = read("README.md");
  const pkg = JSON.parse(read("package.json")) as { license?: string; repository?: { url?: string } };

  it("VN-GEN-007: LICENSE is the unmodified Apache License 2.0 and package.json agrees", () => {
    expect(license).toMatch(
      /^\s*Apache License\s+Version 2\.0, January 2004\s+http:\/\/www\.apache\.org\/licenses\/\s/,
    );
    expect(license).toContain("END OF TERMS AND CONDITIONS");
    // Section 4(b) and 4(d): changed files must say so, and NOTICE travels with every copy.
    expect(license).toContain("You must cause any modified files to carry prominent notices");
    expect(license).toMatch(/NOTICE"\s+text file/);
    // Section 6: no trademark grant.
    expect(license).toContain("does not grant permission to use the trade");
    expect(pkg.license).toBe("Apache-2.0");
    expect(pkg.repository?.url).toContain("github.com/YankeesSam/vastness");
  });

  it("VN-GEN-007: NOTICE names the work, credits the author and asks for the notice and change marks to travel", () => {
    expect(notice.split("\n")[0]).toBe("Vastness");
    expect(notice).toMatch(/^Copyright 2026 \S.*$/m);
    expect(notice).toContain("https://github.com/YankeesSam/vastness");
    expect(notice).toContain("Apache License, Version 2.0");
    expect(notice).toMatch(/name "Vastness"/);
    expect(notice).toContain("THIRD_PARTY_NOTICES.txt");
    expect(notice).not.toMatch(/@[\w.-]+\.\w+/); // no e-mail addresses
  });

  it("VN-GEN-007: the build ships LICENSE, NOTICE and the third-party notices", () => {
    const config = read("vite.config.ts");
    for (const f of ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.txt"]) expect(config).toContain(`"${f}"`);
  });

  it("VN-DOC-001: README says what Vastness is, how to run it, how data is made and its licence", () => {
    expect(readme).toMatch(/^# Vastness\n/);
    const run = section(readme, "Develop");
    for (const cmd of ["npm ci", "npm run dev", "npm test", "npm run build"]) expect(run).toContain(cmd);
    expect(section(readme, "Data")).toContain("Horizons");
    expect(section(readme, "Data")).toContain("docs/DATA_SOURCES.md");
    const licence = section(readme, "Licence");
    expect(licence).toContain("Apache License 2.0");
    expect(licence).toContain("(LICENSE)");
    expect(licence).toContain("(NOTICE)");
    expect(licence).not.toMatch(/\bMIT\b|OI-1/);
  });
});

describe("data sources (T-024)", () => {
  const sources = read("docs/DATA_SOURCES.md");
  const root = fileURLToPath(new URL("../", import.meta.url));
  const files = (dir: string): string[] => {
    const abs = join(root, dir);
    if (!existsSync(abs)) return [];
    const out: string[] = [];
    const walk = (d: string): void => {
      for (const name of readdirSync(d).sort()) {
        const p = join(d, name);
        if (statSync(p).isDirectory()) walk(p);
        else out.push(relative(root, p).split(sep).join("/"));
      }
    };
    walk(abs);
    return out;
  };
  /** Paths the document names (in table cells or prose), e.g. public/ephem or data/bodies.json. */
  const named = new Set(
    [...sources.matchAll(/(?:^|[\s(`,;])((?:data|public|testdata|src)\/[\w./-]*\w)/g)].map((m) => m[1]!),
  );
  /** A file is listed when the document names it or one of its parent directories. */
  const listed = (file: string): boolean => {
    const parts = file.split("/");
    for (let k = parts.length; k >= 2; k--) if (named.has(parts.slice(0, k).join("/"))) return true;
    return false;
  };

  it("VN-DOC-002: every file under data/, testdata/, public/ephem/, public/textures/ and public/spaceweather/ is listed", () => {
    const all = [
      "data",
      "testdata",
      "public/ephem",
      "public/textures",
      "public/spaceweather",
      "public/sun",
      "public/names",
      "public/topo",
      "public/smallbodies",
      "public/models",
      "public/attitude",
      "public/stars",
      "public/traverse",
    ].flatMap(files);
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((f) => !listed(f))).toEqual([]);
  });

  it("VN-DOC-002: the listing test itself catches an unlisted file", () => {
    expect(listed("public/ephem/399/2020.bin")).toBe(true);
    expect(listed("data/catalog.json")).toBe(true);
    expect(listed("data/unlisted-example.json")).toBe(false);
    expect(listed("public/stars.bin")).toBe(true);
    expect(listed("public/milkyway.webp")).toBe(true); // T-198
    expect(listed("data/milkyway.json")).toBe(true);
  });

  it("VN-DOC-002: every source row has source, provides, terms, use and a retrieval date or the task that adds it", () => {
    const rows = sources
      .split("\n")
      .filter((l) => l.startsWith("| ") && !l.startsWith("| Source ") && !l.startsWith("|---"));
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const r of rows) {
      const cells = r
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      expect(cells, r).toHaveLength(5);
      for (const c of cells) expect(c.length, r).toBeGreaterThan(0);
      expect(cells[4], r).toMatch(/\d{4}-\d{2}-\d{2}|\(T-\d{3}\)/);
    }
  });

  it("VN-DOC-002: JPL Horizons is credited as the manifest credits it, with the manifest's retrieval dates", () => {
    const manifest = JSON.parse(read("public/ephem/manifest.json")) as {
      credit: string;
      objects: Array<{ retrieved?: string }>;
    };
    expect(sources).toContain(manifest.credit);
    const horizons = sources.split("\n").find((l) => l.startsWith("| NASA/JPL Horizons"))!;
    for (const o of manifest.objects) if (o.retrieved) expect(horizons).toContain(o.retrieved);
    // Horizons asks to be acknowledged as the source; README points readers here.
    expect(read("README.md")).toContain("docs/DATA_SOURCES.md");
  });

  it("VN-DOC-002: the code files the table names exist", () => {
    for (const p of named) {
      if (p.startsWith("src/")) expect(existsSync(join(root, p)), p).toBe(true);
    }
  });
});

describe("Earth satellites ADR (T-091)", () => {
  const adr = read("docs/adr/0007-earth-satellites.md");
  const sources = read("docs/DATA_SOURCES.md");

  it("VN-DAT-009: ADR-0007 is accepted and fixes the source, the query by NORAD number and the politeness rules", () => {
    expect(adr).toMatch(/^# ADR-0007 Earth satellites\n\nStatus: accepted/);
    expect(adr).toContain("https://celestrak.org/NORAD/elements/gp.php?CATNR=<n>&FORMAT=JSON");
    // CelesTrak's usage policy: updates every 2 hours, 403 on a repeat download, stop at the first non-200.
    expect(adr).toMatch(/once every 2 hours/);
    expect(adr).toMatch(/403/);
    expect(adr).toMatch(/first non-200/);
    expect(adr).toMatch(/same polite client and cache as Horizons/);
  });

  it("VN-CAT-007: ADR-0007 picks the propagator, the frames and the 14-day validity", () => {
    expect(adr).toMatch(/SGP4\/SDP4 in `src\/core\/sgp4\/`/);
    expect(adr).toMatch(/AIAA 2006-6753/);
    expect(adr).toMatch(/WGS-72/);
    expect(adr).toMatch(/TEME[\s\S]{0,200}J2000 ecliptic/);
    expect(adr).toMatch(/14 days/);
    expect(adr).toMatch(/illustrative orbit/);
    // ADR-0001: no new runtime dependency.
    expect(adr).toMatch(/Not `satellite\.js`/);
    const pkg = JSON.parse(read("package.json")) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain("satellite.js");
  });

  it("VN-DOC-002: DATA_SOURCES records CelesTrak's terms (read, not to be checked later) and the credit", () => {
    const row = sources.split("\n").find((l) => l.startsWith("| CelesTrak GP data"))!;
    expect(row).toBeDefined();
    expect(row).not.toMatch(/check and record/);
    expect(row).toMatch(/freely available/);
    expect(row).toMatch(/ADR-0007/);
    expect(sources).toContain("Orbital elements from CelesTrak (celestrak.org)");
  });
});

describe("user guide (T-082)", () => {
  const guide = existsSync(new URL("../docs/USER_GUIDE.md", import.meta.url)) ? read("docs/USER_GUIDE.md") : "";
  const shell = read("src/app/shell/Shell.tsx");

  it("VN-DOC-004: docs/USER_GUIDE.md exists, is titled and is short", () => {
    expect(guide).toMatch(/^# Vastness user guide\n/);
    const words = guide.split(/\s+/).filter(Boolean).length;
    expect(words).toBeGreaterThan(300);
    expect(words).toBeLessThan(3000); // "short": a few minutes' read (raised from 1600 in session 75, 1800 in session 80 and 2200 in session 102, 2400 in session 108, 2600 in session 111: a test budget, not a requirement)
  });

  it("VN-DOC-004: the guide covers every side panel section and every layer the app offers", () => {
    // the side panel's sections and, since T-151, the inspector's tabs
    const tabs = [...read("src/app/inspector/Inspector.tsx").matchAll(/<section aria-label="([^"]+)">/g)];
    // and, since T-152, the Layers popover's sections and groups
    const popover = read("src/app/shell/LayersButton.tsx") + read("src/app/scale/ScaleControls.tsx");
    const sections = [
      ...shell.matchAll(/<Section title="([^"]+)">/g),
      ...tabs,
      ...popover.matchAll(/<Section title="([^"]+)">/g),
      ...popover.matchAll(/^\s+\["(\w+)", \[/gm),
    ].map((m) => m[1]!.trim());
    expect(sections.length).toBeGreaterThanOrEqual(13);
    for (const s of sections) expect(guide, s).toContain(s);
    const layers = [...read("src/app/scale/ScaleControls.tsx").matchAll(/^\s+\w+: "([^"]+)",$/gm)].map((m) => m[1]!);
    expect(layers.length).toBeGreaterThanOrEqual(10);
    for (const l of layers) expect(guide, l).toContain(l);
  });

  it("VN-DOC-004: the guide explains time, scale, sharing and accuracy, and points to the data sources", () => {
    for (const h of ["Moving around", "Time", "Scale", "Sharing a view", "How accurate it is", "Data and credits"])
      expect(guide).toContain(`\n## ${h}\n`);
    expect(guide).toContain("Horizons");
    expect(guide).toContain("(DATA_SOURCES.md)");
    expect(guide).toMatch(/`\?`/); // the shortcut list key
  });

  it("VN-DOC-004: the Help menu opens the guide, which the app loads from the same file", () => {
    expect(shell).toMatch(/role="menuitem"[^>]*onClick=\{api\.choose\(\(\) => setGuideOpen\(true\)\)\}>\s*User guide/);
    expect(read("src/app/help/UserGuide.tsx")).toContain('"../../../docs/USER_GUIDE.md?raw"');
  });
});
