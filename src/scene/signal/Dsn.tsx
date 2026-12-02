import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Points, PointsMaterial } from "three";
import { dsnCache, loadDsn } from "../../app/assets/dsn";
import { useView, viewStore } from "../../app/store/view";
import { BODIES } from "../../core/constants";
import { linksAt, stationOffset } from "../../core/dsn/dsn";
import { sceneFromEcliptic } from "../../core/frames";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex } from "../bodies/positions";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-110 (VN-EXT-012): the Deep Space Network layer: the three complexes as points on Earth's surface, turning with
// it (scaled with Earth's drawn radius, so they stay on the surface in exaggerated scale), and, within an hour of
// the DSN Now snapshot, a line from each complex to every spacecraft its dishes were tracking. Camera-relative,
// float64 difference first.

const COMPLEX_COLOUR = 0xffc861;
const LINK_COLOUR = 0x9fe870;
const MAX_LINKS = 32;
const EARTH = objectIndex(399);
const EARTH_RADIUS_KM = BODIES[399].radiusKm;

export function DsnLayer({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const on = useView((s) => s.layers.dsn);
  useEffect(() => {
    if (on) loadDsn().catch((e: unknown) => console.error("dsn:", e));
  }, [on]);
  const parts = useMemo(() => {
    const g = new Group();
    g.name = "dsn";
    g.visible = false;
    const sitePos = new BufferAttribute(new Float32Array(9), 3);
    const sites = new Points(
      new BufferGeometry().setAttribute("position", sitePos),
      new PointsMaterial({ color: COMPLEX_COLOUR, size: 6, sizeAttenuation: false }),
    );
    const linkPos = new BufferAttribute(new Float32Array(6 * MAX_LINKS), 3);
    const links = new LineSegments(
      new BufferGeometry().setAttribute("position", linkPos),
      new LineBasicMaterial({ color: LINK_COLOUR, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    for (const o of [sites, links]) o.frustumCulled = false;
    g.add(sites, links);
    return { g, sites, links, sitePos, linkPos };
  }, []);
  useEffect(
    () => () => {
      for (const o of [parts.sites, parts.links]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [parts],
  );
  const s = useMemo(() => ({ ecl: new Float64Array(3), sc: new Float64Array(3), world: new Float64Array(9) }), []);

  useFrame(() => {
    const st = viewStore.getState();
    const f = dsnCache.current;
    const show = st.layers.dsn && f !== null && EARTH >= 0 && frame.ok[EARTH] === 1;
    parts.g.visible = show;
    let nSites = 0;
    let nLinks = 0;
    if (show) {
      const cam = rig.cam;
      const k = frame.radius[EARTH]! / EARTH_RADIUS_KM;
      for (let i = 0; i < Math.min(3, f.complexes.length); i++) {
        if (!stationOffset(f.complexes[i]!, st.t, s.ecl)) break;
        sceneFromEcliptic(s.ecl, s.sc);
        for (let a = 0; a < 3; a++) s.world[3 * i + a] = frame.world[3 * EARTH + a]! + k * s.sc[a]!;
        parts.sitePos.setXYZ(
          i,
          s.world[3 * i]! - cam[0]!,
          s.world[3 * i + 1]! - cam[1]!,
          s.world[3 * i + 2]! - cam[2]!,
        );
        nSites = i + 1;
      }
      if (linksAt(f, st.t)) {
        for (const d of f.dishes) {
          const ci = f.complexes.findIndex((c) => c.id === d.complex);
          if (ci < 0 || ci >= nSites) continue;
          for (const l of d.links) {
            const j = objectIndex(l.craft);
            if (j < 0 || frame.ok[j] !== 1 || nLinks >= MAX_LINKS) continue;
            const w = frame.world;
            parts.linkPos.setXYZ(
              2 * nLinks,
              s.world[3 * ci]! - cam[0]!,
              s.world[3 * ci + 1]! - cam[1]!,
              s.world[3 * ci + 2]! - cam[2]!,
            );
            parts.linkPos.setXYZ(2 * nLinks + 1, w[3 * j]! - cam[0]!, w[3 * j + 1]! - cam[1]!, w[3 * j + 2]! - cam[2]!);
            nLinks++;
          }
        }
      }
      parts.sitePos.needsUpdate = true;
      parts.linkPos.needsUpdate = true;
      parts.sites.geometry.setDrawRange(0, nSites);
      parts.links.geometry.setDrawRange(0, 2 * nLinks);
    }
    // For e2e specs: complexes and links drawn, "3:4"; empty when the layer is off or not loaded.
    const v = show ? `${nSites}:${nLinks}` : "";
    if (canvas.dataset.dsn !== v) canvas.dataset.dsn = v;
  }, PRIORITY.objects);

  return <primitive object={parts.g} />;
}
