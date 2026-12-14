// Records the F1 fixtures (testdata/horizons): a handful of small Horizons responses, stored byte for byte, that
// the parser and pipeline tests read instead of the network (VN-DAT-007). Run by hand, rarely:
//   node --experimental-strip-types --no-warnings tools/ephem/record.ts
// Through the polite client (serial, 1 s apart, cached in .cache/horizons). Existing fixtures are kept unless --force.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HorizonsClient } from "./client.ts";
import { lookupParams } from "./check-ids.ts";
import { HORIZONS_LOOKUP_API, observerParams, vectorParams, type VectorQuery } from "./horizons.ts";

/** Fixture name -> query. Short spans keep each file to a few dozen lines. */
export const FIXTURES: Record<string, VectorQuery> = {
  "earth-2000-01": { command: "399", center: "500@10", start: "2000-01-01", stop: "2000-01-04", step: "1 d" },
  "moon-geocentric-2000-01": {
    command: "301",
    center: "500@399",
    start: "2000-01-01",
    stop: "2000-01-01 06:00",
    step: "60 m",
  },
  "voyager1-2000-01": { command: "-31", center: "500@10", start: "2000-01-01", stop: "2000-01-03", step: "1 d" },
  "error-unknown-id": { command: "9999999", center: "500@10", start: "2000-01-01", stop: "2000-01-02", step: "1 d" },
  "error-no-ephemeris": { command: "-31", center: "500@10", start: "1950-01-01", stop: "1950-01-02", step: "1 d" },
  "error-ambiguous": { command: "Mars", center: "500@10", start: "2000-01-01", stop: "2000-01-02", step: "1 d" },
};

/**
 * Lookup API fixtures (VN-DAT-008), lookup-<sstr>.json: every ID in data/bodies.json, two spacecraft, and an ID
 * Horizons does not know.
 */
export const LOOKUP_FIXTURES = [
  "10",
  "199",
  "299",
  "301",
  "399",
  "499",
  "599",
  "699",
  "799",
  "899",
  // T-084 dwarf planets, T-107 comets (SPK IDs)
  "999",
  "1000012",
  "1000025",
  "1000036",
  "1000068",
  "1000093",
  "1000107",
  "1000132",
  "1003667",
  "1003913",
  "20000001",
  // T-186: Vesta
  "20000004",
  // T-190..T-192: Eros, Itokawa, Bennu, Ryugu
  "20000433",
  "20025143",
  "20101955",
  "20136108",
  "20136199",
  "20136472",
  "20162173",
  // T-240: Apophis, Arrokoth, Didymos, Psyche, Dinkinesh, Donaldjohanson, Lucy's Trojans
  "20000016",
  "20000617",
  "20003548",
  "20011351",
  "20015094",
  "20021900",
  "20052246",
  "20065803",
  "20099942",
  "20152830",
  "20486958",
  // T-241: the interstellar visitors 2I/Borisov, 3I/ATLAS, 1I/'Oumuamua
  "1003639",
  "1004083",
  "50788063",
  // T-243: Earth's companions Kamo'oalewa, 2024 PT5, Cruithne, Ushas (2010 TK7), 2020 XL5; T-275: the barycentre
  "20469219",
  "54466137",
  "20003753",
  "20706765",
  "20614689",
  "0",
  "-31",
  "-170",
  "9999999",
];

/** Horizons commands where the ID alone is not one: Ceres by its number (observer tables refuse 20000001), comets
 * by the apparition closest to now (as tools/ephem/main.ts). */
const ROTATION_COMMANDS: Record<string, string> = {
  "20000001": "1;",
  "1000012": "DES=67P;CAP;NOFRAG",
  "20000004": "4;",
  "1000093": "DES=9P;CAP;NOFRAG",
  "20000433": "433;",
  "20025143": "25143;",
  "20101955": "101955;",
};

/**
 * T-098 (VN-SCN-009): observer tables, rotation-<id>.json, for the rotation models: each body seen from the Sun's
 * centre (the Sun from Earth's) every 4 years over 2000-2028, plus 2026-11-27 hourly for 7 hours (the spin). T-126
 * adds the moons that carry a map (VN-EXT-023).
 */
export const ROTATION_FIXTURES: Record<string, VectorQuery> = Object.fromEntries(
  [
    ...["10", "199", "299", "399", "301", "499", "599", "699", "799", "899"],
    // T-126 (VN-EXT-023): the textured moons; T-127 (VN-EXT-024): Phobos and Deimos
    ...["401", "402"],
    ...["501", "502", "503", "504", "601", "602", "603", "604", "605", "606", "608"],
    ...["701", "702", "703", "704", "705", "801", "901"],
    // T-163 (VN-SCN-009): Pluto, Ceres and comet 67P with its shape (VN-EXT-024)
    ...["999", "20000001", "1000012"],
    // T-168 (VN-SCN-009, VN-EXT-024): the small moons with measured shapes, and Vesta
    ...["505", "514", "609", "610", "611", "616", "617", "807", "808", "20000004"],
    // T-166: comet 9P/Tempel 1 with its Deep Impact shape
    ...["1000093"],
    // T-190..T-192 (VN-EXT-029): the small bodies with touchdown sites (Horizons has no rotation model for Ryugu)
    ...["20000433", "20025143", "20101955"],
  ].flatMap((id) => {
    const center = id === "10" ? "500@399" : "500@10";
    const command = ROTATION_COMMANDS[id] ?? id;
    return [
      [`rotation-${id}`, { command, center, start: "2000-01-01", stop: "2028-01-02", step: "1461 d" }],
      [`rotation-${id}-spin`, { command, center, start: "2026-11-27", stop: "2026-11-27 07:00", step: "60 m" }],
    ];
  }),
);

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const dir = fileURLToPath(new URL("../../testdata/horizons/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const client = new HorizonsClient({
    cacheDir: fileURLToPath(new URL("../../.cache/horizons/", import.meta.url)),
    budget: 100,
  });
  for (const [name, q] of Object.entries(FIXTURES)) {
    const file = join(dir, `${name}.json`);
    if (existsSync(file) && !force) continue;
    const r = await client.get(vectorParams(q));
    writeFileSync(file, r.body);
    console.log(`${name}: ${r.fromCache ? "cache" : "fetched"}, ${r.body.length} bytes`);
  }
  for (const [name, q] of Object.entries(ROTATION_FIXTURES)) {
    const file = join(dir, `${name}.json`);
    if (existsSync(file) && !force) continue;
    const r = await client.get(observerParams(q));
    writeFileSync(file, r.body);
    console.log(`${name}: ${r.fromCache ? "cache" : "fetched"}, ${r.body.length} bytes`);
  }
  for (const sstr of LOOKUP_FIXTURES) {
    const file = join(dir, `lookup-${sstr}.json`);
    if (existsSync(file) && !force) continue;
    const r = await client.get(lookupParams(sstr), HORIZONS_LOOKUP_API);
    writeFileSync(file, r.body);
    console.log(`lookup ${sstr}: ${r.fromCache ? "cache" : "fetched"}, ${r.body.length} bytes`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
