import { AU_KM, BODIES, type BodyId } from "./constants";
import type { StateFn } from "./sky/ground";
import { formatUtc } from "./time/scales";
import { WALK_PLANETS } from "./walk";

// T-261 (VN-WEB-009): a printable true-scale strip. The planets' distances from the Sun on the date shown, on a strip
// where Neptune's distance that day spans the chosen paper length between the margins, written as an SVG in
// millimetres (so it prints at true size) with the scale, the date and the credits. Pure: a string, no DOM.

/** Paper lengths offered, the first the default. */
export const POSTER_LENGTHS: readonly { mm: number; name: string }[] = [
  { mm: 297, name: "A4 (297 mm)" },
  { mm: 279.4, name: "US Letter (11 in)" },
  { mm: 420, name: "A3 (420 mm)" },
  { mm: 431.8, name: "US Tabloid (17 in)" },
  { mm: 1000, name: "1 metre" },
  { mm: 2000, name: "2 metres" },
];

/** Blank paper at each end, mm: the Sun sits this far from the left edge, Neptune this far from the right. */
export const POSTER_MARGIN_MM = 12;

/** The strip's height, mm. */
export const POSTER_HEIGHT_MM = 80;

export interface PosterStop {
  id: BodyId;
  name: string;
  /** Distance from the Sun on the day, km. */
  sunKm: number;
  /** Distance from the Sun on the strip, mm. */
  mm: number;
}

export interface PosterStrip {
  /** Paper length, mm. */
  lengthMm: number;
  /** Planets nearest first. */
  stops: PosterStop[];
  /** km of space per mm of paper. */
  kmPerMm: number;
}

/**
 * The planets' places on a strip of paper `lengthMm` long at t (TDB seconds since J2000), Neptune's distance that day
 * spanning the paper between the margins; null when Neptune's position is not known at t. A planet whose position is
 * not known is left out.
 */
export function posterStops(state: StateFn, t: number, lengthMm: number): PosterStrip | null {
  const out = new Float64Array(6);
  const sun = (id: number): number | null => (state(id, t, out) ? Math.hypot(out[0]!, out[1]!, out[2]!) : null);
  const neptune = sun(899);
  const span = lengthMm - 2 * POSTER_MARGIN_MM;
  if (neptune === null || !(neptune > 0) || !(span > 0)) return null;
  const kmPerMm = neptune / span;
  const stops: PosterStop[] = [];
  for (const id of WALK_PLANETS) {
    const d = sun(id);
    if (d !== null) stops.push({ id, name: BODIES[id].name, sunKm: d, mm: d / kmPerMm });
  }
  stops.sort((a, b) => a.mm - b.mm);
  return { lengthMm, stops, kmPerMm };
}

/** The download's file name: the day and the paper length. */
export function posterName(t: number, lengthMm: number): string {
  return `vastness-strip-${formatUtc(t, 0).slice(0, 10)}-${lengthMm}mm.svg`;
}

const escape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A length in the SVG's mm user units, to a micrometre. */
const n = (v: number): string => String(Math.round(v * 1000) / 1000);

const FONT = 2.8; // mm, about 8 pt
const LINE_Y = 58; // the strip's line
const ROW_STEP = 7.5;

/** A rough text width, mm: enough to keep labels apart. */
const textWidth = (s: string, size = FONT): number => s.length * size * 0.56;

/** The strip as an SVG document, sized in mm so it prints at true scale. */
export function posterSvg(strip: PosterStrip, t: number): string {
  const L = strip.lengthMm;
  const H = POSTER_HEIGHT_MM;
  const x0 = POSTER_MARGIN_MM;
  const time = formatUtc(t, 0).replace("T", " ").replace("Z", " UTC");
  const day = time.slice(0, 10);
  const parts: string[] = [];

  parts.push(`<rect x="0" y="0" width="${n(L)}" height="${H}" fill="#fff"/>`);
  parts.push(
    `<text x="${x0}" y="9" font-size="4.2" font-weight="bold">The planets' distances from the Sun on ${day}, to scale</text>`,
  );
  parts.push(
    `<line x1="${x0}" y1="${LINE_Y}" x2="${n(x0 + (strip.stops.at(-1)?.mm ?? 0))}" y2="${LINE_Y}" stroke="#000" stroke-width="0.3"/>`,
  );

  // Labels stand above the line on leaders, left-aligned at their dot. Where labels would touch, the run is laid
  // out as a staircase, the leftmost highest, so no leader crosses a label.
  const items = [
    { x: x0, name: "Sun", sub: null as string | null, r: 1.4, fill: "#f5a623" },
    ...strip.stops.map((s) => ({
      x: x0 + s.mm,
      name: s.name,
      sub: `${(s.sunKm / AU_KM).toFixed(s.sunKm < 10 * AU_KM ? 2 : 1)} AU`,
      r: 0.8,
      fill: "#333",
    })),
  ];
  const width = (i: (typeof items)[number]) => Math.max(textWidth(i.name), i.sub ? textWidth(i.sub, FONT * 0.85) : 0);
  const rows: number[] = [];
  for (let a = 0; a < items.length;) {
    let b = a + 1;
    while (b < items.length && items[b]!.x < items[b - 1]!.x + width(items[b - 1]!) + 1) b++;
    for (let i = a; i < b; i++) rows.push(b - 1 - i);
    a = b;
  }
  items.forEach((it, i) => {
    const base = LINE_Y - 3 - rows[i]! * ROW_STEP; // the label's lower line
    const top = it.sub ? base - FONT * 0.85 - 0.6 : base;
    parts.push(
      `<line x1="${n(it.x)}" y1="${LINE_Y}" x2="${n(it.x)}" y2="${n(top - FONT)}" stroke="#888" stroke-width="0.15"/>`,
    );
    // a label that would run off the right edge ends at its dot instead
    const end = it.x + 0.6 + width(it) > L - 1;
    const at = `x="${n(end ? it.x - 0.6 : it.x + 0.6)}"${end ? ' text-anchor="end"' : ""}`;
    parts.push(`<text ${at} y="${n(top)}" font-size="${FONT}">${escape(it.name)}</text>`);
    if (it.sub)
      parts.push(`<text ${at} y="${n(base)}" font-size="${FONT * 0.85}" fill="#444">${escape(it.sub)}</text>`);
  });
  for (const it of items)
    parts.push(
      `<circle data-body="${escape(it.name)}" cx="${n(it.x)}" cy="${LINE_Y}" r="${it.r}" fill="${it.fill}" stroke="#000" stroke-width="0.1"/>`,
    );

  // the scale: a bar one AU long, and in words
  const auMm = AU_KM / strip.kmPerMm;
  const bar = LINE_Y + 8;
  parts.push(
    `<path d="M${x0} ${bar - 1}V${bar + 1}M${x0} ${bar}H${n(x0 + auMm)}M${n(x0 + auMm)} ${bar - 1}V${bar + 1}" stroke="#000" stroke-width="0.25" fill="none"/>`,
  );
  const perMm = strip.kmPerMm / 1e6;
  const [mant, exp] = (strip.kmPerMm * 1e6).toExponential(2).split("e+");
  const ratio = `${mant} × 10<tspan baseline-shift="super" font-size="${FONT * 0.7}">${exp}</tspan>`;
  parts.push(
    `<text x="${n(x0 + auMm + 2)}" y="${bar + 1}" font-size="${FONT}">1 AU = ${auMm.toFixed(2)} mm · 1 mm = ${perMm.toPrecision(3)} million km · scale 1 : ${ratio}</text>`,
  );
  parts.push(
    `<text x="${x0}" y="${LINE_Y + 14}" font-size="${FONT * 0.85}" fill="#444">Distances from the Sun's centre at ${time}, true to scale along the strip; the dots' sizes are not to scale. Print at 100% (no fit to page).</text>`,
  );
  parts.push(
    `<text x="${x0}" y="${LINE_Y + 18.5}" font-size="${FONT * 0.85}" fill="#444">Positions: NASA/JPL Horizons (JPL, Caltech) · Made with Vastness</text>`,
  );

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(L)}mm" height="${H}mm" viewBox="0 0 ${n(L)} ${H}" font-family="Helvetica, Arial, sans-serif">`,
    `<title>The planets' distances from the Sun on ${day}, to scale</title>`,
    ...parts,
    `</svg>`,
    ``,
  ].join("\n");
}
