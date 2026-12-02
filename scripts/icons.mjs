// T-079 (VN-WEB-003): the app's icons for the web manifest, drawn here so they need no image tool or licence: the
// Sun and one orbit with a planet on the app's dark background. Deterministic PNG output; run `node scripts/icons.mjs`.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const BG = [5, 7, 13];
const SUN = [255, 205, 96];
const ORBIT = [120, 150, 200];
const PLANET = [110, 170, 255];
const SS = 4; // supersamples per axis

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Colour at (x, y) in units of the icon size, centre (0.5, 0.5); everything lies inside the maskable safe circle. */
function shade(x, y) {
  const dx = x - 0.5;
  const dy = y - 0.5;
  const r = Math.hypot(dx, dy);
  const px = 0.5 + 0.3 * Math.cos(-0.7);
  const py = 0.5 + 0.3 * Math.sin(-0.7);
  if (Math.hypot(x - px, y - py) < 0.045) return PLANET;
  if (r < 0.12) return SUN;
  if (Math.abs(r - 0.3) < 0.008) return ORBIT;
  return BG;
}

function png(size) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let j = 0; j < size; j++) {
    raw[j * (size * 3 + 1)] = 0;
    for (let i = 0; i < size; i++) {
      const acc = [0, 0, 0];
      for (let a = 0; a < SS; a++) {
        for (let b = 0; b < SS; b++) {
          const c = shade((i + (a + 0.5) / SS) / size, (j + (b + 0.5) / SS) / size);
          for (let k = 0; k < 3; k++) acc[k] += c[k];
        }
      }
      for (let k = 0; k < 3; k++) raw[j * (size * 3 + 1) + 1 + i * 3 + k] = Math.round(acc[k] / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const dir = new URL("../public/icons/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const size of [192, 512]) writeFileSync(new URL(`icon-${size}.png`, dir), png(size));
