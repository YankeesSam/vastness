schema: 1
from_session: 43
to_session: 44
completed: [T-144]
failed: []
next_task_id: T-143
next_task: "T-143 \"How vast is it?\" walkthrough to the nearest star: past the heliopause and Oort cloud to Proxima and Alpha Centauri (VN-SCL-006, VN-EXT-026)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/tour/steps.ts
  - src/app/tour/tour.ts
  - src/core/neighbours.ts
  - e2e/tour.spec.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, testdata, .cache, dist, nightly, release
tests: "pass (vitest 814 incl. 15 new; e2e 122/123 full run, the 1 is D-005 camera VN-CAM-006 timing, also failing 4/4 on the session-start tree; new e2e neighbours 3/3; typecheck, prettier clean)"
commit: pending
push: pending
notes:
  - T-144 done. Neighbour stars are catalog objects (type "neighbour", ids 9000001.. in data/neighbours.json, 9000901 Gaia BH1) built in src/core/neighbours.ts, and ephemeris objects via withNeighbours (fixed from the Sun, moving with it; no proper motion). Camera target for T-143: cam=9000001,... or setTarget(9000001); fly-to frames by radius (nominal 70,000 km where no diameter).
  - Physical data: `npm run neighbours` (tools/neighbours): JMDC interferometric diameters via VizieR (Harvard mirror), SIMBAD mesFe_h Teff median since 2000; 25/32 radii, 30/32 Teff. Recorded in testdata/neighbours.
  - Stars are pickable only while their rings show (stars layer, camera past ~134 AU); they get no marker or DOM label from Markers (NeighbourStars draws rings and deep labels). Rings are now written camera-relative in float64 per frame (they were off by ~1e6 km as a float32 offset from the Sun).
  - Binaries as components, companions, proper motion and radii JMDC lacks split to T-146.
  - T-143's plan line names docs/content/tour.md, which does not exist: the tour texts live in src/app/tour/steps.ts.
