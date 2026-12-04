schema: 1
from_session: 43
to_session: 44
completed: [T-144]
failed: [nightly d297fb5 (D-020)]
next_task_id: T-147
next_task: "T-147 fix D-020: vitest onTaskUpdate RPC timeout from the long nightly-build test turned the Nightly red"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md (D-020 only)
  - tests/nightly-build.test.ts
  - vitest.config.ts
  - package.json
  - .github/workflows/nightly.yml
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, testdata, .cache, dist, nightly, release
tests: "pass (vitest 814 incl. 15 new; e2e 122/123 full run, the 1 is D-005 camera VN-CAM-006 timing, also failing 4/4 on the session-start tree; new e2e neighbours 3/3; typecheck, prettier clean)"
commit: 33ba4be
push: ok
notes:
  - Nightly failed at d297fb5 (https://github.com/YankeesSam/vastness/actions/runs/47259325003): D-020's vitest RPC timeout, all tests passed; T-147 (P0) is now NOW, T-143 next after it.
  - T-144 done. Neighbour stars are catalog objects (type "neighbour", ids 9000001.. in data/neighbours.json, 9000901 Gaia BH1) built in src/core/neighbours.ts, and ephemeris objects via withNeighbours (fixed from the Sun, moving with it; no proper motion). Camera target for T-143: cam=9000001,... or setTarget(9000001); fly-to frames by radius (nominal 70,000 km where no diameter).
  - Physical data: `npm run neighbours` (tools/neighbours): JMDC interferometric diameters via VizieR (Harvard mirror), SIMBAD mesFe_h Teff median since 2000; 25/32 radii, 30/32 Teff. Recorded in testdata/neighbours.
  - Stars are pickable only while their rings show (stars layer, camera past ~134 AU); they get no marker or DOM label from Markers (NeighbourStars draws rings and deep labels). Rings are now written camera-relative in float64 per frame (they were off by ~1e6 km as a float32 offset from the Sun).
  - Binaries as components, companions, proper motion and radii JMDC lacks split to T-146.
  - T-143's plan line names docs/content/tour.md, which does not exist: the tour texts live in src/app/tour/steps.ts.
  - Web app served at http://192.168.1.166:8770/ (200) from e713500.
