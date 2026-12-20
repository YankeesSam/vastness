schema: 1
from_session: 98
to_session: 99
completed: [T-268]
failed: []
next_task_id: T-269
next_task: "Meteor showers (W-070): parent comets' debris streams crossing Earth's orbit (Swift-Tuttle/Perseids, Phaethon/Geminids, Halley/Orionids and Eta Aquariids), peak dates and radiants (VN-SCN-021)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/scene/orbits/ (list first)
  - src/core/orbits/ (list first)
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-021 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1402/1402; typecheck, prettier; e2e chromium spaceweather + visual + charts 31/31)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-268: src/scene/spaceweather/Magnetospheres.tsx, core profiles in src/core/spaceweather/magnetosphere.ts (revolvedProfile, magnetopauseProfile, bowShockProfile, beltOutline, dipoleAxis IGRF-13 2020, JUPITER_STANDOFF 45/100, JUPITER_ALPHA 0.5 schematic). Lathe shells, additive rim-lit; geometry rebuilt only when the wind hour changes.
  - Magnetopause and bow shock only for hours SWPC served (swpc.json holds 2026-11-27 only); belts and Jupiter whenever the layer is on. Canvas data-magnetopause "r0,bs,belts" or "belts"; data-jupiter-magnetopause "45-100".
  - True scale only: Earth x1000 in exaggerated scale would put the magnetopause near 0.5 AU.
  - Screens: test-results/magnetosphere.png, magnetosphere-jupiter.png (not baselines).
  - Still needs-user: T-296, T-194, T-259. D-043, D-044, D-045 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
