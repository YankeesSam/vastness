// T-105 (VN-EXT-010): builds public/smallbodies from the Minor Planet Center's MPCORB.DAT.gz (about 95 MB, one request,
// cached in .cache/mpc, read as a stream). MPCORB's terms ask that its header travels with the data and that the MPC
// is credited, so the header is written beside the packed file:
//   npm run mpc [-- --offline]

import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";
import { epochSeconds, packedEpochJd, packSmallBodies, POPULATIONS } from "../../src/core/smallbodies/pack.ts";
import { stableStringify } from "../ephem/main.ts";
import { parseRecord, selectBodies, toBodies, type MpcRecord } from "./select.ts";

const URL_ = "https://www.minorplanetcenter.net/iau/MPCORB/MPCORB.DAT.gz";
const USER_AGENT = "vastness-mpc-fetch (+https://github.com/YankeesSam/vastness)";
export const MPC_CREDIT =
  "Small-body orbits from MPCORB, provided by the International Astronomical Union's Minor Planet Center";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const file = path(".cache/mpc/MPCORB.DAT.gz");
  const meta = `${file}.meta.json`;
  if (!existsSync(file)) {
    if (process.argv.includes("--offline")) throw new Error("offline and not cached");
    mkdirSync(path(".cache/mpc"), { recursive: true });
    const res = await fetch(URL_, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(1_200_000) });
    if (res.status !== 200 || !res.body) throw new Error(`MPC: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${file}.tmp`));
    const date = new Date(res.headers.get("date") ?? Date.now()).toISOString().slice(0, 10);
    writeFileSync(meta, JSON.stringify({ url: URL_, retrieved: date }));
    renameSync(`${file}.tmp`, file);
  }
  const { retrieved } = JSON.parse(readFileSync(meta, "utf8")) as { retrieved: string };
  const header: string[] = [];
  const records: MpcRecord[] = [];
  let inHeader = true;
  let read = 0;
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    if (inHeader) {
      header.push(line.trimEnd());
      if (line.startsWith("----------")) inHeader = false;
      continue;
    }
    const r = parseRecord(line);
    if (!r) continue;
    read++;
    records.push(r);
  }
  if (read < 1_000_000) throw new Error(`MPCORB: only ${read} orbits read`);
  const picked = selectBodies(records);
  const { bodies, epoch } = toBodies(picked);
  const bin = packSmallBodies(bodies, epochSeconds(packedEpochJd(epoch)));
  mkdirSync(path("public/smallbodies"), { recursive: true });
  writeFileSync(path("public/smallbodies/mpc.bin"), bin);
  writeFileSync(path("public/smallbodies/MPCORB-HEADER.txt"), `${header.join("\n")}\n`);
  const counts = Object.fromEntries(POPULATIONS.map((p, k) => [p.key, bodies.filter((b) => b.pop === k).length]));
  writeFileSync(
    path("data/smallbodies.json"),
    stableStringify({
      source: URL_,
      retrieved,
      credit: MPC_CREDIT,
      epoch: new Date((packedEpochJd(epoch) - 2_440_587.5) * 86_400_000).toISOString().slice(0, 10),
      orbits_read: read,
      count: bodies.length,
      counts,
      bytes: bin.length,
    }),
  );
  console.log(`mpc: ${bodies.length} of ${read} orbits, epoch ${epoch}, ${bin.length} bytes`, counts);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
