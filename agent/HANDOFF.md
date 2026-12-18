schema: 1
from_session: 84
to_session: 85
completed: [T-260]
failed: []
next_task_id: T-234
next_task: "fix D-001 (W-060): npm audit tinypool via vitest 3; try vitest 4/5, keep only if every test stays green and ADR-0001 is updated"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md (D-001 only)
  - package.json
  - vitest.config.ts
  - docs/adr/0001-stack.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1300/1300; e2e Chromium 190/190; typecheck, prettier). Firefox and WebKit left to CI."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-260 export: "Export picture or video" in the ⋮ menu (WebGL only). Picture: CaptureProbe sets the pixel ratio to the multiple, renders once and copies the canvas in the same task (no preserveDrawingBuffer), then restores; capped at the GPU's MAX_RENDERBUFFER_SIZE/MAX_VIEWPORT_DIMS and 16384.
  - Time-lapse: a 2D canvas copies each frame in addAfterEffect with the credits stamped, captureStream(30) into MediaRecorder (vp9, vp8, webm, mp4 in that order). It records at the current time rate; closing the dialog cancels it.
  - Credits: exportCredits() lists Horizons always plus one line per layer on (textures incl. GIBS Earth days, stars, Milky Way, constellations, exoplanets, small bodies, space weather, topography, names, DSN, hazard). HTML labels and panels are not in the picture (said in the dialog).
  - e2e/export.spec.ts: the record test is Chromium only (engines differ in MediaRecorder types).
  - T-194 skipped: needs-user (Yutu traverse table) still unmet. T-234 is the first open slice of the s76 list.
  - Local e2e: run with E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039); CI is green.
open_defects_blocking: []
optimizations_applied: []
