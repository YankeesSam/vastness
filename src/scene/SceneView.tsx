import { reducedMotion } from "./motion";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CaptureProbe } from "./capture";
import { useEffect, useMemo, useState } from "react";
import { Quaternion, Vector3 } from "three";
import { preloadEphemeris, streamSpacecraft } from "../app/assets/loader";
import { useView, viewStore } from "../app/store/view";
import { QUALITY } from "../core/quality";
import { testParams } from "../app/testparams";
import { VERTICAL_FOV_DEG } from "../core/camera/presets";
import type { Ephemeris } from "../core/ephem/ephemeris";
import { Atmospheres } from "./bodies/Atmospheres";
import { Bodies, createBodyFrame, type BodyFrame } from "./bodies/Bodies";
import { amountFor, stepAmount } from "../core/scale/mapping";
import { viewWidthKm } from "../core/scale/indicator";
import { airDensity, AIRS } from "../core/density";
import { bearings } from "../app/audio/bearings";
import { cameraPlace, viewReadout } from "../app/scale/readout";
import { apparentPositions, DRAWN_BODIES, drawnPositions, SCENE_OBJECTS, worldPositions } from "./bodies/positions";

/** Indices of the spacecraft in SCENE_OBJECTS (not the dwarf planets or comets, T-084, T-107). */
const SPACECRAFT = SCENE_OBJECTS.flatMap((o, i) => (o.kind === "spacecraft" ? [i] : []));

/** Indices of the Earth satellites in SCENE_OBJECTS. */
const SATELLITES = SCENE_OBJECTS.flatMap((o, i) => (o.kind === "satellite" ? [i] : []));
import { FAR_KM, MIN_NEAR_KM } from "./origin";
import { CalloutLabels, Callouts, createCalloutFrame } from "./callouts/Callouts";
import { Controls } from "./camera/Controls";
import { LightPulse } from "./pulse/Pulse";
import { CommandSignal } from "./signal/Signal";
import { DsnLayer } from "./signal/Dsn";
import { Traverses } from "./landings/Traverse";
import { HazardLayer } from "./neo/Hazard";
import { UncertaintyClouds } from "./neo/Uncertainty";
import { Labels } from "./labels/Labels";
import { createNameFrame, SurfaceLabels, SurfaceNamesLayer } from "./labels/Surface";
import { createDeepBoard, DeepLabels, DeepLabelsLayer } from "./labels/Deep";
import { BeyondLayer } from "./heliosphere/Beyond";
import { DustLayer } from "./heliosphere/Dust";
import { HeliosphereLayer } from "./heliosphere/Heliosphere";
import { LocalIsmLayer } from "./heliosphere/LocalIsm";
import { CurrentSheetLayer } from "./spaceweather/CurrentSheet";
import { Markers } from "./labels/Markers";
import { createScreenFrame, type ScreenFrame } from "./labels/screen";
import { Orbits } from "./orbits/Orbits";
import { SpacecraftModels } from "./spacecraft/Model";
import { SmallBodies, wantMoons } from "./bodies/Small";
import { FaintRings, SaturnRings } from "./bodies/Rings";
import { Stars } from "./stars/Stars";
import { MilkyWay } from "./stars/MilkyWay";
import { GaiaStars } from "./stars/Gaia";
import { NeighbourStars } from "./stars/Neighbours";
import { ExoHosts } from "./stars/ExoHosts";
import { ExoSystemLayer } from "./stars/ExoSystem";
import { Constellations } from "./stars/Constellations";
import { TransitZone } from "./stars/TransitZone";
import { StarSpheres } from "./stars/Spheres";
import { SunGlow } from "./sun/SunGlow";
import { SunImage } from "./sun/SunImage";
import { AuroraOvals } from "./spaceweather/Aurora";
import { L1Marker } from "./spaceweather/L1";
import { Magnetospheres } from "./spaceweather/Magnetospheres";
import { MeteorStreams } from "./orbits/MeteorStreams";
import { HabitableZoneLayer } from "./heliosphere/HabitableZone";
import { SunWobble } from "./sun/Wobble";
import { GravityLayer } from "./gravity/Gravity";
import { LightSphereLayer } from "./stars/LightSphere";
import { Storms } from "./spaceweather/Storms";
import { SmallBodyCloud } from "./smallbodies/SmallBodyCloud";
import { CometTails } from "./comets/Tails";
import { Trails } from "./trails/Trails";
import { Picker } from "./Picker";
import { RenderStatsProbe } from "./stats/RenderStatsProbe";
import { createRig, RigContext, useRig } from "./rig";
import { RideFrames } from "./spacecraft/RideFrames";
import { OriginCamera, PRIORITY } from "./Scene";

/** VN-TIM-004: the frame clock advances simulation time by the frame's real seconds. */
function FrameClock() {
  useFrame((_, dt) => viewStore.getState().tick(dt), PRIORITY.clock);
  return null;
}

/**
 * Fills the frame's true positions from the ephemeris at the store's time (missing chunks load lazily), moves the
 * scale amount toward the store's mode (VN-SCL-003), and maps true to drawn positions and radii (VN-SCL-002).
 */
function BodyStates({ eph, frame }: { eph: Ephemeris | null; frame: BodyFrame }) {
  const canvas = useThree((s) => s.gl.domElement);
  const rig = useRig();
  const first = useMemo(() => ({ done: false }), []);
  useFrame((_, dt) => {
    const st = viewStore.getState();
    const target = amountFor(st.scale);
    // a view that starts in exaggerated scale (a link, F5) is placed at once
    frame.scale.amount = first.done ? stepAmount(frame.scale.amount, target, dt, reducedMotion()) : target;
    first.done = true;
    wantMoons(frame, st, rig.cam); // T-114: moons far from the camera are not asked for
    if (eph) worldPositions(eph, st.t, frame.truth, frame.ok, frame.outside, frame.illustrative, frame.wanted);
    // VN-SCN-012: where Earth sees them; the canvas carries data-lighttime with the number moved
    const moved =
      eph && st.layers.lighttime
        ? String(apparentPositions(eph, st.t, frame.truth, frame.ok, frame.illustrative))
        : null;
    if (moved === null) delete canvas.dataset.lighttime;
    else if (canvas.dataset.lighttime !== moved) canvas.dataset.lighttime = moved;
    drawnPositions(frame.scale.amount, frame.truth, frame.ok, frame.world, frame.radius);
    // For e2e specs: the scale amount, 2 decimals.
    const a = frame.scale.amount.toFixed(2);
    if (canvas.dataset.scaleAmount !== a) canvas.dataset.scaleAmount = a;
  }, PRIORITY.states);
  return null;
}

/** VN-INF-026: the bodies with air and their places in the frame. */
const AIR_AT = AIRS.map((air) => ({ air, i: SCENE_OBJECTS.findIndex((o) => o.id === air.id) })).filter((a) => a.i >= 0);

const VOYAGER_1 = SCENE_OBJECTS.findIndex((o) => o.id === -31);

/** VN-SCL-004: measures the view for the scale bar: its width at the focus and Voyager 1's distance from the Sun. */
function ScaleProbe({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const size = useThree((s) => s.size);
  useFrame(() => {
    const aspect = size.height > 0 ? size.width / size.height : 1;
    viewReadout.widthKm = viewWidthKm(rig.orbit.distance, (VERTICAL_FOV_DEG * Math.PI) / 180, aspect);
    const ride = rig.ride;
    if (!ride) viewReadout.rideFov = null;
    else {
      const tan = Math.tan((ride.fovDeg * Math.PI) / 360);
      viewReadout.rideFov ??= { h: 0, v: 0 };
      viewReadout.rideFov.h = (360 / Math.PI) * Math.atan(tan * aspect);
      viewReadout.rideFov.v = ride.fovDeg;
    }
    const v = VOYAGER_1;
    viewReadout.voyager1Km =
      v >= 0 && frame.ok[v] && frame.ok[0]
        ? Math.hypot(
            frame.truth[3 * v]! - frame.truth[0]!,
            frame.truth[3 * v + 1]! - frame.truth[1]!,
            frame.truth[3 * v + 2]! - frame.truth[2]!,
          )
        : null;
    // VN-INF-026: scene axes (x, z, -y) back to ecliptic; heights only where bodies are at their true size
    const c = cameraPlace;
    c.ok = frame.ok[0] === 1 && frame.scale.amount === 0;
    const x = rig.cam[0]! - frame.world[0]!;
    const y = rig.cam[1]! - frame.world[1]!;
    const z = rig.cam[2]! - frame.world[2]!;
    c.sun[0] = x;
    c.sun[1] = -z;
    c.sun[2] = y;
    c.airId = null;
    let densest = 0;
    for (const { air, i } of AIR_AT) {
      if (!frame.ok[i]) continue;
      const h =
        Math.hypot(
          rig.cam[0]! - frame.world[3 * i]!,
          rig.cam[1]! - frame.world[3 * i + 1]!,
          rig.cam[2]! - frame.world[3 * i + 2]!,
        ) - SCENE_OBJECTS[i]!.radiusKm;
      const n = airDensity(air, h);
      if (n <= densest) continue;
      densest = n;
      c.airId = air.id;
      c.heightKm = Math.max(0, h);
    }
  }, PRIORITY.objects);
  return null;
}

/**
 * T-280 (VN-ACC-005): while the sound around you is on, where the labelled objects and the selected one are from the
 * camera, in its axes. After Markers, which chooses the labels.
 */
function BearingsProbe({ frame, screen }: { frame: BodyFrame; screen: ScreenFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const s = useMemo(() => ({ inverse: new Quaternion(), v: new Vector3() }), []);
  useFrame(() => {
    if (!bearings.wanted) return;
    const { selection } = viewStore.getState();
    s.inverse.copy(camera.quaternion).invert();
    let n = 0;
    for (let i = 0; i < SCENE_OBJECTS.length; i++) {
      const o = SCENE_OBJECTS[i]!;
      const selected = o.id === selection;
      if (!frame.ok[i] || !(selected || screen.set.shown[i])) continue;
      const w = frame.world;
      s.v.set(w[3 * i]! - rig.cam[0]!, w[3 * i + 1]! - rig.cam[1]!, w[3 * i + 2]! - rig.cam[2]!);
      s.v.applyQuaternion(s.inverse);
      const b = (bearings.list[n++] ??= { id: 0, kind: "body", x: 0, y: 0, z: 0, priority: 0, selected: false });
      b.id = o.id;
      b.kind = o.kind;
      b.x = s.v.x;
      b.y = s.v.y;
      b.z = s.v.z;
      b.priority = screen.set.priority[i]!;
      b.selected = selected;
    }
    bearings.list.length = n;
  }, PRIORITY.objects);
  return null;
}

/**
 * Sets data-scene-ready="1" on the canvas once a frame has rendered with every object placed or known to be outside
 * its coverage (or the ephemeris failed to load), data-bodies to the count placed, data-spacecraft to the
 * spacecraft placed and data-satellites to the Earth satellites placed (VN-CAT-007). e2e specs wait for the first.
 * VN-UI-005, VN-PRF-004: data-first-frame="1" once a frame has rendered with the Sun, planets and Moon settled;
 * onFirstFrame then starts the spacecraft downloads, which stream in without holding the view back.
 */
function ReadyMarker({ frame, failed, onFirstFrame }: { frame: BodyFrame; failed: boolean; onFirstFrame(): void }) {
  const canvas = useThree((s) => s.gl.domElement);
  useFrame(() => {
    if (canvas.dataset.firstFrame !== "1") {
      let natural = 0;
      for (let i = 0; i < DRAWN_BODIES.length; i++) natural += frame.ok[i]! | frame.outside[i]!;
      if (natural === DRAWN_BODIES.length || failed) {
        canvas.dataset.firstFrame = "1";
        onFirstFrame();
      }
    }
    let n = 0;
    let settled = 0;
    for (let i = 0; i < frame.ok.length; i++) {
      n += frame.ok[i]!;
      settled += frame.ok[i]! | frame.outside[i]!;
    }
    let b = 0;
    for (let i = 0; i < DRAWN_BODIES.length; i++) b += frame.ok[i]!;
    let sats = 0;
    for (const i of SATELLITES) sats += frame.ok[i]!;
    let c = 0;
    for (const i of SPACECRAFT) c += frame.ok[i]!;
    const bodies = String(b);
    const craft = String(c);
    const satellites = String(sats);
    if (canvas.dataset.bodies !== bodies) canvas.dataset.bodies = bodies;
    if (canvas.dataset.spacecraft !== craft) canvas.dataset.spacecraft = craft;
    if (canvas.dataset.satellites !== satellites) canvas.dataset.satellites = satellites;
    if (canvas.dataset.sceneReady !== "1" && (settled === frame.ok.length || failed)) canvas.dataset.sceneReady = "1";
  });
  return null;
}

/** For e2e specs: data-quality on the canvas names the tier drawn (VN-PRF-003). */
function QualityMarker() {
  const canvas = useThree((s) => s.gl.domElement);
  const quality = useView((s) => s.quality);
  useEffect(() => {
    canvas.dataset.quality = quality;
  }, [canvas, quality]);
  return null;
}

// VN-UI-001, VN-SCN-004: the full-window 3D view. Render units are km; the camera sits at the origin (floating
// origin) and the depth buffer is logarithmic (ADR-0004).
export function SceneView() {
  const rig = useMemo(() => {
    const cam = testParams.cam;
    if (!cam) return createRig();
    const r = createRig(cam.distanceKm, cam.target); // F5: a reference view starts at its camera
    r.orbit.azimuth = cam.azimuth;
    r.orbit.elevation = cam.elevation;
    return r;
  }, []);
  const frame = useMemo(() => createBodyFrame(), []);
  const screen = useMemo(() => createScreenFrame(), []);
  const names = useMemo(() => createNameFrame(), []);
  const deep = useMemo(() => createDeepBoard(), []);
  const callouts = useMemo(() => createCalloutFrame(), []);
  const [eph, setEph] = useState<Ephemeris | null>(null);
  const [failed, setFailed] = useState(false);
  // VN-PRF-003: the tier caps the pixel ratio
  const quality = useView((s) => s.quality);

  useEffect(() => {
    let live = true;
    preloadEphemeris(viewStore.getState().t)
      .then((e) => {
        if (live) setEph(e);
      })
      .catch((err: unknown) => {
        console.error("ephemeris:", err);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    // T-157 (D-029, VN-UI-001): an opaque dark sky behind the canvas in every theme
    <div style={{ position: "absolute", inset: 0, background: "var(--sky, #05070d)" }} data-testid="sky">
      <Canvas
        camera={{ position: [0, 0, 0], fov: VERTICAL_FOV_DEG, near: MIN_NEAR_KM, far: FAR_KM }}
        gl={{ antialias: true, logarithmicDepthBuffer: true }}
        dpr={[1, QUALITY[quality].maxPixelRatio]}
      >
        <RigContext.Provider value={rig}>
          <FrameClock />
          <QualityMarker />
          <CaptureProbe />
          <RenderStatsProbe />
          <BodyStates eph={eph} frame={frame} />
          <Controls frame={frame} />
          <OriginCamera />
          <MilkyWay frame={frame} />
          <Stars frame={frame} />
          <GaiaStars frame={frame} />
          <NeighbourStars frame={frame} board={deep} />
          <StarSpheres frame={frame} />
          <HeliosphereLayer frame={frame} board={deep} />
          <BeyondLayer eph={eph} frame={frame} board={deep} />
          <LocalIsmLayer frame={frame} board={deep} />
          <DustLayer frame={frame} board={deep} />
          <CurrentSheetLayer frame={frame} board={deep} />
          <ExoSystemLayer frame={frame} board={deep} />
          <ExoHosts frame={frame} board={deep} />
          <TransitZone frame={frame} board={deep} />
          <Constellations frame={frame} board={deep} />
          <Bodies frame={frame} />
          <SmallBodies frame={frame} />
          <Atmospheres frame={frame} />
          <SaturnRings frame={frame} />
          <FaintRings frame={frame} />
          <SunImage frame={frame} />
          <SunGlow frame={frame} />
          <Storms frame={frame} />
          <SmallBodyCloud frame={frame} />
          <CometTails eph={eph} frame={frame} />
          <L1Marker frame={frame} />
          <GravityLayer eph={eph} frame={frame} board={deep} />
          <LightSphereLayer frame={frame} board={deep} />
          <AuroraOvals frame={frame} />
          <Magnetospheres frame={frame} />
          <MeteorStreams frame={frame} board={deep} />
          <HabitableZoneLayer frame={frame} board={deep} />
          <SunWobble eph={eph} frame={frame} board={deep} />
          <Orbits eph={eph} frame={frame} />
          <Trails eph={eph} frame={frame} />
          <SpacecraftModels frame={frame} />
          <Markers frame={frame} screen={screen} />
          <BearingsProbe frame={frame} screen={screen} />
          <SurfaceNamesLayer frame={frame} names={names} />
          <Picker screen={screen} />
          <ScaleProbe frame={frame} />
          <Callouts frame={frame} screen={screen} callouts={callouts} />
          <RideFrames />
          <LightPulse frame={frame} />
          <CommandSignal eph={eph} />
          <DsnLayer frame={frame} />
          <Traverses frame={frame} />
          <HazardLayer frame={frame} />
          <UncertaintyClouds eph={eph} frame={frame} />
          <DeepLabelsLayer board={deep} />
          <ReadyMarker
            frame={frame}
            failed={failed}
            onFirstFrame={() => {
              if (eph)
                streamSpacecraft(eph, viewStore.getState().t).catch(() => {
                  // per-chunk failures show as "error" states (VN-EPH-007 reasons), not here
                });
            }}
          />
        </RigContext.Provider>
      </Canvas>
      <SurfaceLabels names={names} />
      <DeepLabels board={deep} />
      <Labels screen={screen} />
      <CalloutLabels callouts={callouts} />
    </div>
  );
}
