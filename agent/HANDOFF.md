schema: 1
from_session: 24
to_session: 25
completed: [T-096]
failed: []
next_task_id: T-106
next_task: "T-106 SPICE C-kernel attitude: CK reader, quaternion tracks, models turn by it"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/scene/spacecraft/Model.tsx
  - src/scene/spacecraft/attitude.ts
  - tools/models/sources.ts
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, testdata, .cache, dist
tests: pass (vitest 617; e2e 82/82 with --workers=2; typecheck, prettier, check-deps, check-size 424 KB clean; ephem:check not run, no ephemeris change)
commit: ac62c37
push: ok
notes:
  - Model axes are each source file's own (Y up mostly); T-106 needs a fixed turn per model from them to the SPICE spacecraft frame. primary/secondary in data/models.json (from tools/models/sources.ts) are read off rendered sheets and, for solar cells, off face normals.
  - Panels do not articulate (one merged mesh): where panels and antenna cannot both point, the panels win (Clipper, OSIRIS-APEX, LRO).
  - Voyager, New Horizons, Galileo and OSIRIS-REx were scaled to a published dimension; the others were already in metres.
  - Cassini's model carries Huygens at all dates; Galileo's shows the antenna open; OSIRIS-APEX uses the OSIRIS-REx model with its return capsule.
  - Spacecraft keep 8 % of their colour on the unlit side so they read against the sky. No screenshot baseline changed.
  - A spacecraft's framing and closest approach now use its true radius (was 5 m for all).
  - Earth satellites (ISS, Hubble, ...) still have no model; NASA 3D Resources has ISS, Hubble, Landsat, TDRS and GOES if wanted.
  - npm run models needs the Playwright Chromium; sources are cached in .cache/models (about 80 MB, includes unused candidates). JUICE could get a model if ESA states terms for the SPICE archive's OBJ files.
  - T-047 (needs-user) skipped - Settings > Actions > "Allow GitHub Actions to create pull requests".
  - nightly 4276688-nightly ok; web app LAN http://192.168.1.166:8770/ (200) and http://localhost:8770/ (200).
