import { useEffect, useRef, useState } from "react";
import { BODIES } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { bodyRadiusKm } from "../../core/landings";
import { constellationLabels, constellationSegments, type ConstellationFile } from "../../core/sky/constellations";
import type { StateFn } from "../../core/sky/ground";
import {
  angularRadiusDeg,
  bodyPlace,
  directionAltAz,
  localFrame,
  starPlace,
  type LocalFrame,
  type Observer,
} from "../../core/sky/localsky";
import { altAzGrid, CARDINALS, clampLook, compass, HORIZON, projector, type Look } from "../../core/sky/skyview";
import { colourFromBv, decodeStars, STAR_STRIDE, starAlpha, starSizePx, type StarSet } from "../../core/sky/stars";
import { formatUtc } from "../../core/time/scales";
import { loadConstellations } from "../../scene/stars/Constellations";
import { loadAsset, loadEphemeris } from "../assets/loader";
import { useView, viewStore } from "../store/view";
import styles from "./GroundView.module.css";
import { PhoneGuide } from "./PhoneGuide";
import { PassesPanel } from "../info/PassesPanel";
import { bodyName, PlacePicker, placeName } from "./PlacePicker";

// T-249 (VN-SCN-016), T-250 (VN-SCN-025): the ground view. The user stands at a place on Earth or another body and
// sees the sky of the time shown: horizon, cardinal points, an alt-az grid, the Sun, Moon and planets at their
// apparent places (src/core/sky/localsky.ts) and the Bright Star Catalogue, with the constellation figures when that
// layer is on. A full-window overlay drawn on a 2D canvas in a stereographic projection (src/core/sky/skyview.ts):
// drag or the arrow keys to look round, the wheel or plus and minus to zoom. The place stays in this tab: it is not
// sent anywhere or stored (VN-GEN-008). What is above the horizon is also listed as text (VN-ACC-002).

const SUN = 10;
const EARTH = 399;
const MOON = 301;
/** The Sun, Moon, planets and Pluto, drawn when above the horizon; Earth too when stood elsewhere. */
const SKY_BODIES = [SUN, MOON, 199, 299, EARTH, 499, 599, 699, 799, 899, 999];
const DAY = 86_400;
const DEFAULT_LOOK: Look = { az: 180, alt: 25, fov: 110 };

const nameOf = bodyName;

/** How dark the sky is, 0 (day) to 1 (night), from the Sun's altitude; airless bodies are always dark. */
function darkness(body: number, sunAlt: number | null): number {
  if (body !== EARTH && body !== 499 && body !== 606) return 1;
  if (sunAlt === null) return 1;
  return Math.max(0, Math.min(1, (-sunAlt - 0) / 12));
}

const DAY_SKY: Record<number, [number, number, number]> = {
  [EARTH]: [70, 120, 190],
  499: [190, 150, 110],
  606: [150, 110, 50],
};
const GROUND: Record<number, string> = { [EARTH]: "#18241a", 499: "#4a2a1a", 301: "#333336", 606: "#3a2a14" };

export interface SkyItem {
  id: number;
  name: string;
  alt: number;
  az: number;
  /** Angular radius, degrees. */
  radius: number;
}

/** The bodies' places from the observer (those the ephemeris has). */
export function skyItems(f: LocalFrame, state: StateFn, t: number, refract: boolean): SkyItem[] {
  const out: SkyItem[] = [];
  for (const id of SKY_BODIES) {
    const p = bodyPlace(f, state, id, t, refract);
    if (!p) continue;
    const r = id === SUN ? BODIES[10].radiusKm : bodyRadiusKm(id);
    out.push({ id, name: nameOf(id), alt: p.alt, az: p.az, radius: angularRadiusDeg(r, p.distance) });
  }
  return out;
}

interface Data {
  eph: Ephemeris;
  stars: StarSet | null;
  figures: { seg: Float64Array; labels: { name: string; dir: Float64Array }[] } | null;
}

function draw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  look: Look,
  obs: Observer,
  t: number,
  data: Data,
  refract: boolean,
  constellations: boolean,
): SkyItem[] | null {
  const state: StateFn = (id, tt, out) => {
    if (id === SUN) {
      out.fill(0, 0, 6);
      return true;
    }
    return data.eph.state(id, tt, out) === "ok";
  };
  const f = localFrame(obs, t, state);
  ctx.clearRect(0, 0, w, h);
  if (!f) return null;
  const items = skyItems(f, state, t, refract);
  const sun = items.find((i) => i.id === SUN) ?? null;
  const dark = darkness(obs.body, sun?.alt ?? null);
  const day = DAY_SKY[obs.body];
  const night: [number, number, number] = [4, 6, 14];
  const sky = day ? night.map((n, k) => Math.round(n + (1 - dark) * (day[k]! - n))) : night;
  ctx.fillStyle = `rgb(${sky[0]}, ${sky[1]}, ${sky[2]})`;
  ctx.fillRect(0, 0, w, h);

  const p = projector(look, w, h);
  const o = [0, 0];
  const ad = [0, 0];
  const rgb = new Float32Array(3);

  // stars, fading in as the sky darkens
  if (data.stars && dark > 0) {
    const s = data.stars;
    for (let k = 0; k < s.count; k++) {
      const i = STAR_STRIDE * k;
      const mag = s.data[i + 3]!;
      if (mag > 6.5) continue;
      starPlace(f, s.data.subarray(i, i + 3), ad, refract);
      if (ad[0]! < -1 || !p.project(ad[0]!, ad[1]!, o)) continue;
      if (o[0]! < -4 || o[0]! > w + 4 || o[1]! < -4 || o[1]! > h + 4) continue;
      const a = starAlpha(mag, dark);
      if (a < 0.02) continue;
      colourFromBv(s.data[i + 4]!, rgb);
      ctx.fillStyle = `rgba(${Math.round(255 * rgb[0]!)}, ${Math.round(255 * rgb[1]!)}, ${Math.round(255 * rgb[2]!)}, ${a})`;
      const r = starSizePx(mag) / 2;
      ctx.beginPath();
      ctx.arc(o[0]!, o[1]!, Math.max(0.6, r), 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  // constellation figures (VN-SCN-017) when that layer is on
  if (constellations && data.figures) {
    ctx.strokeStyle = `rgba(127, 166, 224, ${0.25 + 0.4 * dark})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const a = [0, 0];
    const b = [0, 0];
    const seg = data.figures.seg;
    for (let i = 0; i < seg.length; i += 6) {
      directionAltAz(f, seg.subarray(i, i + 3), ad);
      if (!p.project(ad[0]!, ad[1]!, a)) continue;
      directionAltAz(f, seg.subarray(i + 3, i + 6), ad);
      if (!p.project(ad[0]!, ad[1]!, b)) continue;
      if (Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) > w) continue;
      ctx.moveTo(a[0]!, a[1]!);
      ctx.lineTo(b[0]!, b[1]!);
    }
    ctx.stroke();
    ctx.fillStyle = `rgba(150, 180, 230, ${0.5 + 0.4 * dark})`;
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const l of data.figures.labels) {
      directionAltAz(f, l.dir, ad);
      if (ad[0]! > -2 && p.project(ad[0]!, ad[1]!, o)) ctx.fillText(l.name, o[0]!, o[1]!);
    }
  }

  // the Sun, Moon and planets
  ctx.textAlign = "left";
  ctx.font = "12px system-ui, sans-serif";
  for (const it of items) {
    if (it.alt < -it.radius - 1 || !p.project(it.alt, it.az, o)) continue;
    const r = Math.max(it.id === SUN ? 6 : it.id === MOON || it.id === EARTH ? 5 : 2.5, it.radius * p.pxPerDeg);
    ctx.fillStyle =
      it.id === SUN ? "#fff3c4" : it.id === MOON ? "#d8d8d0" : it.id === EARTH ? "#7fb0ff" : "rgb(255, 236, 200)";
    if (it.id === SUN) {
      ctx.shadowColor = "rgba(255, 230, 150, 0.9)";
      ctx.shadowBlur = 24;
    }
    ctx.beginPath();
    ctx.arc(o[0]!, o[1]!, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.fillText(it.name, o[0]! + r + 4, o[1]! - r - 2);
  }

  // the ground: cells below the horizon filled as one path, so there are no seams
  ctx.fillStyle = GROUND[obs.body] ?? "#2a2622";
  ctx.beginPath();
  const c = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  for (let alt = -90; alt < 0; alt += 6)
    for (let az = 0; az < 360; az += 6) {
      const corners: [number, number][] = [
        [alt, az],
        [alt, az + 6],
        [alt + 6, az + 6],
        [alt + 6, az],
      ];
      if (!corners.every(([a, z], k) => p.project(a, z, c[k]!))) continue;
      ctx.moveTo(c[0]![0]!, c[0]![1]!);
      for (let k = 1; k < 4; k++) ctx.lineTo(c[k]![0]!, c[k]![1]!);
      ctx.closePath();
    }
  ctx.fill();

  // horizon, grid and cardinal points
  const poly = (pts: readonly (readonly [number, number])[]) => {
    let pen = false;
    let lx = 0;
    let ly = 0;
    for (const [a, z] of pts) {
      if (!p.project(a, z, o)) {
        pen = false;
        continue;
      }
      // a jump across the field is the line going behind the viewer: lift the pen
      if (pen && Math.hypot(o[0]! - lx, o[1]! - ly) > w / 2) pen = false;
      if (pen) ctx.lineTo(o[0]!, o[1]!);
      else ctx.moveTo(o[0]!, o[1]!);
      pen = true;
      lx = o[0]!;
      ly = o[1]!;
    }
  };
  ctx.strokeStyle = "rgba(160, 200, 255, 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const l of altAzGrid().lines) poly(l);
  ctx.stroke();
  ctx.strokeStyle = "rgba(200, 220, 255, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  poly(HORIZON);
  ctx.stroke();
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const cp of CARDINALS) {
    if (!p.project(0, cp.az, o)) continue;
    ctx.fillStyle = cp.label.length === 1 ? "#ffd27f" : "rgba(255, 210, 127, 0.6)";
    ctx.fillText(cp.label, o[0]!, o[1]! + 18);
  }
  return items;
}

const fmtAlt = (i: SkyItem): string =>
  `${i.name} ${i.alt.toFixed(1)}° high in the ${compass(i.az)} (azimuth ${i.az.toFixed(1)}°)`;

export function GroundView({
  observer,
  onObserver,
  onClose,
}: {
  observer: Observer;
  onObserver(o: Observer): void;
  onClose(): void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [data, setData] = useState<Data | null>(null);
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [refract, setRefract] = useState(false);
  const [items, setItems] = useState<SkyItem[] | null>(null);
  const [guide, setGuide] = useState(false);
  const [passes, setPasses] = useState(false);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const constellations = useView((s) => s.layers.constellations);
  const t = useView((s) => s.t);
  const paused = useView((s) => s.paused);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // the ephemeris first, then the stars; the constellation figures when that layer is on
  useEffect(() => {
    let live = true;
    void loadEphemeris().then(async (eph) => {
      await eph.load(
        viewStore.getState().t,
        SKY_BODIES.filter((id) => eph.has(id)),
      );
      if (live) setData((d) => d ?? { eph, stars: null, figures: null });
      const buf = await loadAsset("stars.bin");
      if (live) setData((d) => (d ? { ...d, stars: decodeStars(buf) } : d));
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!constellations || !data || data.figures) return;
    let live = true;
    void loadConstellations().then((file: ConstellationFile) => {
      const figures = { seg: constellationSegments(file, "lines"), labels: constellationLabels(file) };
      if (live) setData((d) => (d ? { ...d, figures } : d));
    });
    return () => {
      live = false;
    };
  }, [constellations, data]);

  // keep the chunks for the time shown in memory
  const loadedAt = useRef<number | null>(null);
  useEffect(() => {
    if (!data) return;
    if (loadedAt.current !== null && Math.abs(t - loadedAt.current) < 10 * DAY) return;
    loadedAt.current = t;
    void data.eph
      .load(
        t,
        SKY_BODIES.filter((id) => data.eph.has(id)),
      )
      .then(() => setLook((l) => ({ ...l })));
  }, [data, t]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const got = draw(ctx, w, h, look, observer, t, data, refract, constellations);
    setItems(got);
    setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
  }, [data, look, observer, t, refract, constellations]);

  // redraw on resize
  useEffect(() => {
    const on = () => setLook((l) => ({ ...l }));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  const drag = useRef<{ x: number; y: number; look: Look } | null>(null);
  const pxPerDeg = (): number => {
    const w = canvasRef.current?.clientWidth ?? 800;
    return projector(look, w, 1).pxPerDeg;
  };
  const turn = (dAz: number, dAlt: number) => setLook((l) => clampLook({ ...l, az: l.az + dAz, alt: l.alt + dAlt }));
  const zoom = (k: number) => setLook((l) => clampLook({ ...l, fov: l.fov * k }));

  const up = items?.filter((i) => i.alt > 0).sort((a, b) => b.alt - a.alt) ?? [];
  const sun = items?.find((i) => i.id === SUN);
  const step = (s: number) => {
    viewStore.getState().setPaused(true);
    viewStore.getState().setTime(viewStore.getState().t + s);
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="ground-title">
      <header className={styles.bar}>
        <h2 id="ground-title" className={styles.title}>
          Sky from {placeName(observer)}
        </h2>
        <PlacePicker observer={observer} onChange={onObserver} />
        <span className={styles.group}>
          <button type="button" onClick={() => step(-DAY)} aria-label="Back a day">
            −1 d
          </button>
          <button type="button" onClick={() => step(-3600)} aria-label="Back an hour">
            −1 h
          </button>
          <output className={styles.time} aria-label="Time shown">
            {formatUtc(t, 0).slice(0, 16).replace("T", " ")} UTC
          </output>
          <button type="button" onClick={() => step(3600)} aria-label="Forward an hour">
            +1 h
          </button>
          <button type="button" onClick={() => step(DAY)} aria-label="Forward a day">
            +1 d
          </button>
          <button type="button" onClick={() => viewStore.getState().setPaused(!paused)}>
            {paused ? "Run" : "Pause"}
          </button>
        </span>
        <span className={styles.group}>
          {observer.body === EARTH && (
            <label>
              <input type="checkbox" checked={refract} onChange={(e) => setRefract(e.target.checked)} /> Refraction
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={constellations}
              onChange={(e) => viewStore.getState().setLayer("constellations", e.target.checked)}
            />{" "}
            Constellations
          </label>
        </span>
        <span className={styles.group} aria-label="Face">
          {(["N", "E", "S", "W"] as const).map((d, i) => (
            <button
              key={d}
              type="button"
              aria-label={`Face ${["north", "east", "south", "west"][i]}`}
              onClick={() => setLook((l) => ({ ...l, az: 90 * i, alt: 20 }))}
            >
              {d}
            </button>
          ))}
          <button type="button" aria-label="Look straight up" onClick={() => setLook((l) => ({ ...l, alt: 90 }))}>
            Up
          </button>
        </span>
        {observer.body === EARTH && (
          <button type="button" aria-pressed={guide} onClick={() => setGuide((g) => !g)}>
            Phone guide
          </button>
        )}
        {observer.body === EARTH && (
          <button type="button" aria-pressed={passes} onClick={() => setPasses((v) => !v)}>
            Satellite passes
          </button>
        )}
        <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
          Close
        </button>
      </header>
      <div className={styles.stage}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          tabIndex={0}
          role="img"
          aria-label={`The sky from ${placeName(observer)}, looking ${compass(look.az)} ${look.alt.toFixed(0)}° up`}
          data-ground-ready={items ? "1" : undefined}
          data-sun-alt={sun ? sun.alt.toFixed(2) : undefined}
          data-sun-az={sun ? sun.az.toFixed(2) : undefined}
          data-look={`${look.az.toFixed(1)},${look.alt.toFixed(1)},${look.fov.toFixed(1)}`}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY, look };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const k = pxPerDeg();
            setLook(
              clampLook({ ...d.look, az: d.look.az - (e.clientX - d.x) / k, alt: d.look.alt + (e.clientY - d.y) / k }),
            );
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onWheel={(e) => zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15)}
          onKeyDown={(e) => {
            const s = look.fov / 20;
            const k: Record<string, () => void> = {
              ArrowLeft: () => turn(-s, 0),
              ArrowRight: () => turn(s, 0),
              ArrowUp: () => turn(0, s),
              ArrowDown: () => turn(0, -s),
              "+": () => zoom(1 / 1.2),
              "=": () => zoom(1 / 1.2),
              "-": () => zoom(1.2),
            };
            const f = k[e.key];
            if (!f) return;
            e.preventDefault();
            e.stopPropagation();
            f();
          }}
        />
        {guide && observer.body === EARTH && (
          <PhoneGuide
            observer={observer}
            look={look}
            targets={items ?? []}
            size={size}
            onLook={(v) => setLook((l) => clampLook({ ...l, ...v }))}
          />
        )}
        {passes && observer.body === EARTH && (
          <div className={styles.passes}>
            <PassesPanel
              place={observer}
              t={t}
              onShow={(p) => {
                viewStore.getState().setPaused(true);
                viewStore.getState().setTime(p.max.t);
                setLook((l) => clampLook({ ...l, az: p.max.az, alt: p.max.alt }));
              }}
            />
          </div>
        )}
      </div>
      <section className={styles.list} aria-label="Above the horizon">
        <h3>Above the horizon</h3>
        {items === null ? (
          <p>{data ? "No sky for this place and time." : "Loading…"}</p>
        ) : up.length === 0 ? (
          <p>Nothing listed is up.</p>
        ) : (
          <ul>
            {up.map((i) => (
              <li key={i.id} data-sky-body={i.id}>
                {fmtAlt(i)}
              </li>
            ))}
          </ul>
        )}
        <p className={styles.note}>
          Apparent places (light-time and aberration){observer.body === EARTH && refract ? ", with refraction" : ""}.
          Your place stays in this tab: it is not sent anywhere or saved. Drag or use the arrow keys to look round; the
          wheel or plus and minus zoom.
        </p>
      </section>
    </div>
  );
}
