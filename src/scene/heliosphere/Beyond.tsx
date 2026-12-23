import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
} from "three";
import { useView, viewStore } from "../../app/store/view";
import { AU_KM } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import {
  asymptotePosition,
  encounterLabel,
  encounterTdb,
  ESCAPE_SPAN_YEARS,
  ESCAPING_PROBES,
  lineSteps,
  probeAsymptote,
} from "../../core/escape";
import { FLYBYS, flybyLabel, flybyPath } from "../../core/flybys";
import { sceneFromEcliptic } from "../../core/frames";
import { pixelRadius } from "../../core/labels/declutter";
import { JULIAN_YEAR_S } from "../../core/lighttime";
import { neighbourById, neighbourPosition } from "../../core/neighbours";
import { SGL_AU, sglArrival } from "../../core/sgl";
import { PC_KM } from "../../core/sky/gaia";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-284 (VN-SCN-028), T-285 (VN-SCN-029), T-291 (VN-SCL-009): beyond the solar system, one optional layer. The escaping
// probes' straight lines over 100,000 years with their published star encounters marked; Scholz's star and Gliese 710
// on their lines past the Sun, the closest approach marked; and the solar gravitational lens' focal line, from 548 AU
// out on the side away from the chosen star, with a mark where each probe crosses 548 AU. Everything hangs on one group
// at Sun - camera in float64 (ADR-0004); vertices are float32 km from the Sun, a rounding far below a pixel at the
// distances where a line is long enough to be shown. Labels appear once their line is long enough on screen.
// The canvas carries data-beyond: probe lines, encounter marks, flybys, lens (0 or 1), "5,7,2,1".

const SUN = 0;
/** A line or mark nearer the Sun than this on screen, px, is not labelled. */
const LABEL_MIN_PX = 45;
const MARK_PX = 6;
/** The focal line is drawn this far out, AU; the focus itself goes on. */
const LENS_TO_AU = 3000;
/** A star's line goes on this far past its closest approach or its place now, km. */
const PAST_KM = PC_KM;

/** The first step of a long line (lineSteps), km. */
const FIRST_STEP_KM = 1e10;

const PROBE_CSS = "#8fd3ff";
const STAR_CSS = "#ffb37a";
const LENS_CSS = "#ffe27a";

interface Tag {
  text: string;
  colour: string;
  /** Scene axes, km from the Sun. */
  at: Float64Array;
  km: number;
  priority: number;
}

function scene(ecl: ArrayLike<number>): Float64Array {
  return sceneFromEcliptic(ecl, new Float64Array(3));
}

function tag(text: string, colour: string, ecl: ArrayLike<number>, priority: number): Tag {
  return { text, colour, at: scene(ecl), km: Math.hypot(ecl[0]!, ecl[1]!, ecl[2]!), priority };
}

function positions(points: readonly ArrayLike<number>[]): BufferGeometry {
  const pos = new Float32Array(3 * points.length);
  points.forEach((p, i) => pos.set(scene(p), 3 * i));
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  return g;
}

function line(points: readonly ArrayLike<number>[], colour: string, opacity: number): Line {
  const l = new Line(
    positions(points),
    new LineBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }),
  );
  l.frustumCulled = false;
  l.renderOrder = 3;
  return l;
}

function marks(points: readonly ArrayLike<number>[], colour: string, sizePx: number): Points {
  const p = new Points(
    positions(points),
    new PointsMaterial({ color: colour, size: sizePx, sizeAttenuation: false, transparent: true, depthWrite: false }),
  );
  p.frustumCulled = false;
  p.renderOrder = 4;
  return p;
}

interface Part {
  objects: (Line | Points)[];
  tags: Tag[];
}

function dispose(p: Part): void {
  for (const o of p.objects) {
    o.geometry.dispose();
    (o.material as LineBasicMaterial | PointsMaterial).dispose();
  }
}

/** Two stars past the Sun. */
function flybyPart(dpr: number): Part {
  const part: Part = { objects: [], tags: [] };
  for (const f of FLYBYS) {
    const p = flybyPath(f);
    const speed = Math.hypot(p.v[0]!, p.v[1]!, p.v[2]!);
    const t = p.years * JULIAN_YEAR_S;
    const past = PAST_KM / speed;
    const on = (s: number) => Float64Array.from(p.p, (x, i) => x + s * p.v[i]!);
    part.objects.push(
      line(
        // out from the closest approach, both ways
        [
          ...lineSteps(FIRST_STEP_KM / speed, t - Math.min(0, t) + past)
            .map((s) => on(t - s))
            .reverse(),
          ...lineSteps(FIRST_STEP_KM / speed, Math.max(0, t) + past - t).map((s) => on(t + s)),
        ],
        STAR_CSS,
        0.7,
      ),
      marks([p.at, p.p], STAR_CSS, MARK_PX * dpr),
    );
    part.tags.push(tag(flybyLabel(f), STAR_CSS, p.at, 12), tag(`${f.name} today`, STAR_CSS, p.p, 6));
  }
  return part;
}

/** The focal line opposite a star. */
function lensPart(starId: number): Part {
  const star = neighbourById(starId);
  if (!star) return { objects: [], tags: [] };
  const s = neighbourPosition(star, new Float64Array(3));
  const l = Math.hypot(s[0]!, s[1]!, s[2]!);
  const at = (au: number) => s.map((x) => (-x / l) * au * AU_KM);
  return {
    objects: [line([at(0), at(SGL_AU)], LENS_CSS, 0.25), line([at(SGL_AU), at(LENS_TO_AU)], LENS_CSS, 0.95)],
    tags: [
      tag(
        `Sun's gravitational lens for ${star.name} · focus from ${Math.round(SGL_AU)} AU out`,
        LENS_CSS,
        at(SGL_AU),
        11,
      ),
    ],
  };
}

interface Probes extends Part {
  lines: number;
  encounters: number;
}

/** The probes' lines, from their last stored states. */
async function probesPart(eph: Ephemeris, dpr: number): Promise<Probes> {
  const out: Probes = { objects: [], tags: [], lines: 0, encounters: 0 };
  const at: Float64Array[] = [];
  const asymptotes = await Promise.all(ESCAPING_PROBES.map((p) => probeAsymptote(eph, p.id)));
  ESCAPING_PROBES.forEach((p, i) => {
    const a = asymptotes[i];
    if (!a) return;
    const end = asymptotePosition(a, a.t + ESCAPE_SPAN_YEARS * JULIAN_YEAR_S, new Float64Array(3));
    out.objects.push(
      line(
        lineSteps(FIRST_STEP_KM, ESCAPE_SPAN_YEARS * JULIAN_YEAR_S * a.speed).map((s) =>
          a.from.map((x, k) => x + s * a.dir[k]!),
        ),
        PROBE_CSS,
        0.75,
      ),
    );
    out.tags.push(tag(`${p.name} in ${ESCAPE_SPAN_YEARS.toLocaleString("en-US")} years`, PROBE_CSS, end, 8));
    out.lines++;
    for (const e of p.encounters) {
      if (e.kyr * 1000 > ESCAPE_SPAN_YEARS) continue; // past the line's end: in the panel only
      const m = asymptotePosition(a, encounterTdb(e), new Float64Array(3));
      at.push(m);
      out.tags.push(tag(`${p.name} · ${encounterLabel(e)}`, PROBE_CSS, m, 7));
      out.encounters++;
    }
    // where it crosses 548 AU; the year is in the panel, worked out from its speed at the time shown
    const last = Float64Array.from([...a.from, ...a.dir.map((x) => x * a.speed)]);
    const cross = sglArrival(a.t, last);
    if (cross === null) return;
    const c = asymptotePosition(a, cross, new Float64Array(3));
    at.push(c);
    out.tags.push(tag(`${p.name} at ${Math.round(SGL_AU)} AU`, PROBE_CSS, c, 9));
  });
  if (at.length > 0) out.objects.push(marks(at, PROBE_CSS, MARK_PX * dpr));
  return out;
}

export function BeyondLayer({ eph, frame, board }: { eph: Ephemeris | null; frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);
  const on = useView((s) => s.layers.beyond);
  const lensStar = useView((s) => s.lensStar);

  const x = useMemo(() => {
    const group = new Group();
    group.name = "beyond";
    group.visible = false;
    return {
      group,
      rel: new Float64Array(3),
      flybys: null as Part | null,
      lens: null as Part | null,
      probes: null as Probes | null,
    };
  }, []);

  // built when the layer is first shown; the probes' last chunks (about 12 kB each) load then
  useEffect(() => {
    if (!on) return;
    const part = flybyPart(dpr);
    x.flybys = part;
    if (part.objects.length > 0) x.group.add(...part.objects);
    invalidate();
    return () => {
      x.flybys = null;
      x.group.remove(...part.objects);
      dispose(part);
    };
  }, [on, dpr, x, invalidate]);
  useEffect(() => {
    if (!on) return;
    const part = lensPart(lensStar);
    x.lens = part;
    if (part.objects.length > 0) x.group.add(...part.objects);
    invalidate();
    return () => {
      x.lens = null;
      x.group.remove(...part.objects);
      dispose(part);
    };
  }, [on, lensStar, x, invalidate]);
  useEffect(() => {
    if (!on || !eph) return;
    let live = true;
    let part: Probes | null = null;
    probesPart(eph, dpr)
      .then((p) => {
        if (!live) {
          dispose(p);
          return;
        }
        part = p;
        x.probes = p;
        if (p.objects.length > 0) x.group.add(...p.objects);
        invalidate();
      })
      .catch((err: unknown) => console.error("escaping probes:", err));
    return () => {
      live = false;
      if (!part) return;
      x.probes = null;
      x.group.remove(...part.objects);
      dispose(part);
    };
  }, [on, eph, dpr, x, invalidate]);

  useFrame(() => {
    const st = viewStore.getState();
    const show = st.layers.beyond && frame.ok[SUN] === 1;
    x.group.visible = show;
    if (!show) {
      if (canvas.dataset.beyond !== undefined) delete canvas.dataset.beyond;
      return;
    }
    toCamera(frame.world, rig.cam, x.rel, 3 * SUN);
    x.group.position.set(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    if (st.layers.labels) {
      const dSun = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      for (const part of [x.flybys, x.lens, x.probes]) {
        if (!part) continue;
        for (const l of part.tags)
          if (pixelRadius(l.km, dSun, fov, height) > LABEL_MIN_PX)
            pushDeep(
              board,
              l.text,
              l.colour,
              x.rel[0]! + l.at[0]!,
              x.rel[1]! + l.at[1]!,
              x.rel[2]! + l.at[2]!,
              l.priority,
            );
      }
    }
    // For e2e specs.
    const text = `${x.probes?.lines ?? 0},${x.probes?.encounters ?? 0},${x.flybys ? FLYBYS.length : 0},${x.lens?.objects.length ? 1 : 0}`;
    if (canvas.dataset.beyond !== text) canvas.dataset.beyond = text;
  }, PRIORITY.objects);

  return <primitive object={x.group} />;
}
