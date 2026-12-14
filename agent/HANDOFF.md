schema: 1
from_session: 78
to_session: 79
completed: [T-238, T-240, T-246, T-247, T-248, T-292]
failed: []
next_task_id: T-294
next_task: "fix D-036 (type:acc): body fits refine missed segments with finer samples so Apophis's 2029-04-13 pass holds 10 km"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/ephem/main.ts
  - tools/ephem/fit.ts
  - tools/ephem/spacecraft.ts
  - src/core/ephem/targets.test.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1225/1225; e2e 191/191 after the count updates; ephem:check 99/99; typecheck, prettier clean)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Batch at the user's request ("at least 5"): T-238, T-240, T-246, T-247, T-248, T-292.
  - D-036 (type:acc, opened this session): Apophis misses 114 km at its 2029 Earth pass (1 h samples; the body pipeline has no finer refetch). Start rule puts it first: T-294.
  - T-239 left: models (NASA 3D Resources, check terms per model), list groups, e2e selecting Solar Orbiter, BepiColombo, Artemis I Orion. Events for the 13 missions already landed (T-238).
  - New schema field ephem_until (catalog, spacecraft): DART stops at its impact, Dawn at 2018-11-01 (its derelict Ceres orbit runs to 2043 in Horizons).
  - Tianwen-1: Horizons has the cruise only (to 2021-02-10), so its parent is the Sun. MAVEN status "unclear" (contact lost 2025-12-06); Horizons ends 2026-03-01.
  - Landing-site aliases "Tianwen-1" (Zhurong) and "Hayabusa2" (Tamatebako) removed: they now name catalog spacecraft.
  - Ground view core (T-248) is ready for T-249 (scene): bodyAltAz/starAltAz in src/core/sky/ground.ts; precessionNutation is exported from src/core/sgp4/teme.ts.
  - The "Visited asteroids" layer is now "Mission asteroids" (it holds targets not yet visited).
open_defects_blocking: [D-036]
optimizations_applied: []
