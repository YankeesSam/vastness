schema: 1
from_session: 97
to_session: 98
completed: [T-267]
failed: []
next_task_id: T-268
next_task: "Magnetospheres scene (W-069): magnetopause and bow shock from magnetosphereOf(windAt(t)), Van Allen belts at their usual L-shells, Jupiter's magnetosphere to scale (standoff 45-100 RJ) (VN-SCN-020)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/core/spaceweather/magnetosphere.ts
  - src/core/spaceweather/model.ts (windAt)
  - src/scene/spaceweather/ (list first)
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-020 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1397/1397; typecheck, prettier). No e2e (core only)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-267: src/core/spaceweather/magnetosphere.ts. Shue 1998 magnetopauseRadius(dp, bz, theta) in Earth radii; bow shock standoff by Farris & Russell 1994 from the fast magnetosonic Mach number (nominal sound speed 50 km/s, SWPC has no hourly temperature), shape bowShockRadius conic e 0.81 (Farris 1991). magnetosphereOf(hour) is null without density or speed; missing Bz/Bt taken as 0 / 5 nT and listed in `nominal` (show that in the panel).
  - Quiet 5 cm^-3, 400 km/s, Bz 0: r0 10.9 RE, bow shock about 14.3 RE. Storm grid n 20-60, v 700-900, Bz -20..-50 all under 7 RE.
  - Dp counts protons only (no alpha contribution), as Shue's fit used.
  - Jupiter's magnetosphere (45-100 RJ) and the Van Allen belts are T-268's; no core model for them yet.
  - Still needs-user: T-296, T-194, T-259. D-043, D-044, D-045 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
