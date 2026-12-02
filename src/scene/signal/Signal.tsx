import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial, Points, PointsMaterial } from "three";
import { viewStore } from "../../app/store/view";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { sceneFromEcliptic } from "../../core/frames";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { exchangeFor, signalAt, type Command, type Exchange } from "./signal";

// T-088 (VN-EXT-004): the command and its reply in the scene: the whole path faint (Earth when sent, the spacecraft
// when it arrives, Earth when the reply lands), the leg in flight bright up to the signal, and the signal itself as
// a point of constant size. Drawn at true positions (scene frame, camera-relative, float64 difference first); it
// moves in simulation time, so the time rate scales it.

const COLOUR = 0x7fe3ff;

/** Writes world point src[o..o+2] minus the camera (float64 difference, then float32) into attr's vertex i. */
function rel(src: ArrayLike<number>, o: number, cam: ArrayLike<number>, attr: BufferAttribute, i: number) {
  attr.setXYZ(i, src[o]! - cam[0]!, src[o + 1]! - cam[1]!, src[o + 2]! - cam[2]!);
}

export function CommandSignal({ eph }: { eph: Ephemeris | null }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const parts = useMemo(() => {
    const g = new Group();
    g.name = "command-signal";
    g.visible = false;
    const pathPos = new BufferAttribute(new Float32Array(9), 3);
    const path = new Line(
      new BufferGeometry().setAttribute("position", pathPos),
      new LineBasicMaterial({ color: COLOUR, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    const legPos = new BufferAttribute(new Float32Array(6), 3);
    const leg = new Line(
      new BufferGeometry().setAttribute("position", legPos),
      new LineBasicMaterial({ color: COLOUR, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    const dotPos = new BufferAttribute(new Float32Array(3), 3);
    const dot = new Points(
      new BufferGeometry().setAttribute("position", dotPos),
      new PointsMaterial({ color: COLOUR, size: 7, sizeAttenuation: false, depthWrite: false, transparent: true }),
    );
    for (const o of [path, leg, dot]) o.frustumCulled = false;
    g.add(path, leg, dot);
    return { g, path, leg, dot, pathPos, legPos, dotPos };
  }, []);
  useEffect(
    () => () => {
      for (const o of [parts.path, parts.leg, parts.dot]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [parts],
  );
  const memo = useMemo(
    () => ({
      cmd: null as Command | null,
      x: null as Exchange | null,
      /** No exact position along the way: nothing to draw for this command. */
      failed: false,
      scene: new Float64Array(9),
      sig: new Float64Array(3),
      tmp: new Float64Array(3),
    }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const cmd = st.command;
    if (cmd !== memo.cmd) {
      memo.x = null;
      memo.failed = false;
      memo.cmd = cmd;
    }
    if (cmd && eph && memo.x === null && !memo.failed) {
      const x = exchangeFor(eph, cmd);
      if (x === null) memo.failed = true;
      else if (x !== "loading") {
        memo.x = x;
        [x.from, x.craft, x.back].forEach((p, k) => {
          sceneFromEcliptic(p, memo.tmp);
          memo.scene.set(memo.tmp, 3 * k);
        });
      }
    }
    const x = memo.x;
    const phase = x ? signalAt(x, st.t, memo.tmp) : null;
    const on = phase === "up" || phase === "down";
    parts.g.visible = on;
    if (on) {
      const cam = rig.cam;
      sceneFromEcliptic(memo.tmp, memo.sig);
      for (let k = 0; k < 3; k++) rel(memo.scene, 3 * k, cam, parts.pathPos, k);
      rel(memo.scene, phase === "up" ? 0 : 3, cam, parts.legPos, 0);
      rel(memo.sig, 0, cam, parts.legPos, 1);
      rel(memo.sig, 0, cam, parts.dotPos, 0);
      parts.pathPos.needsUpdate = true;
      parts.legPos.needsUpdate = true;
      parts.dotPos.needsUpdate = true;
    }
    // For e2e specs: the leg in flight ("up", "down"), "done", "before", "none" (no exact position), or empty.
    const d = phase ?? (memo.failed ? "none" : "");
    if (canvas.dataset.signal !== d) canvas.dataset.signal = d;
  }, PRIORITY.objects);

  return <primitive object={parts.g} />;
}
