schema: 1
from_session: 87
to_session: 88
completed: [T-256]
failed: []
next_task_id: T-257
next_task: "night lights and limbs (W-056): Black Marble city lights across the terminator and atmospheric limb glow for Earth, Venus, Mars, Titan"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - docs/DATA_SOURCES.md (grep Black Marble, textures)
  - tools/textures/
  - src/scene/bodies/
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-018 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1319/1319; typecheck, prettier, check-deps). e2e chromium: constellations 3/3, visual 14/14, gaia, budget 2/2, ground 4/4, smoke 2/2."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-256: src/core/sky/propermotion.ts moves each star along a straight line in space (u + w t). public/stars.bin is now v2 (STAR_STRIDE 8, adding w from the BSC proper motions, parallax and RV), rebuilt from the cached dump. The stars and constellation figures are placed at the sim time plus the store's deepYears (canvas data-star-epoch); boundaries and names stay fixed. The "Star epoch" slider is in Layers > Sky and quality.
  - Fastest BSC proper motion is Groombridge 1830 (HR 4550, 7.06"/yr), not 61 Cyg.
  - The Gaia neighbourhood does not move yet: the cached Gaia response has no pmra/pmdec/radial_velocity, so it is split to T-295 (one polite re-fetch).
  - The ground view (GroundView.tsx) still draws the stars at J2000; they are within arcminutes of their positions today.
  - T-194 skipped: needs-user (Yutu traverse table) still unmet.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
