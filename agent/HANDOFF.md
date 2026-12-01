schema: 1
from_session: 23
to_session: 24
completed: [T-114, T-103, T-111, T-105]
failed: []
next_task_id: T-096
next_task: "T-096 real spacecraft models from NASA 3D Resources (ESA for JUICE), reduced at build time, loaded in range"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/scene/spacecraft/Model.tsx
  - src/scene/spacecraft/model.ts
  - tools/topo/build.ts
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, testdata, .cache, dist
tests: pass (vitest 606; e2e 81/81 with --workers=2, D-008 at the default 4; ephem:check 61/61; check-ids 106; typecheck, prettier, check-deps, check-size 419 KB clean)
commit: 742e9ba
push: ok
notes:
  - Session 23 was a user-asked batch of four tasks around bodies and surfaces. No screenshot baseline changed; every new layer is off by default.
  - The app now loads ephem/index.json, not manifest.json; both are written by npm run ephem. A whole offline run matches public/ephem in all 1860 files except index.json, which differed only in key order (merge vs fresh); the writer is fixed (D-010, after 9a274b2) and reproduces the committed index.json from both, so a further whole run was not repeated.
  - Saturn's exaggerated zone now reaches its ring edge (clearKm), so spacecraft near Saturn (Cassini) are also pushed clear of the drawn rings.
  - Share links dropped the layer list when more than ten layers were on (the pattern allowed 10 letters); fixed, with a test.
  - .cache/topo holds 650 MB and .cache/mpc 95 MB of source files; both tools run --offline from them. A tool run needs the Playwright Chromium for topo only.
  - Venus topography has the Magellan data's polar and strip gaps filled from neighbours; seams are in the source. The Mercury GeoTIFF starts at longitude 0 with scale 0.5 (caught by the anchor check).
  - Moons have no textures or rotation; their eclipse shadows on planets are not drawn.
  - T-047 (needs-user) skipped - Settings > Actions > "Allow GitHub Actions to create pull requests".
  - nightly 742e9ba-nightly ok; web app LAN http://192.168.1.166:8770/ (200) and http://localhost:8770/ (200); D-009 closed.
