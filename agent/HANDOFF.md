schema: 1
from_session: 39
to_session: 40
completed: [T-129, T-130, T-131, T-132]
failed: []
next_task_id: T-123
next_task: "T-123 NASA Image and Video Library in the info panel (VN-EXT-021)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/net/polite.ts
  - tools/epic/
  - src/app/info/
  - data/catalog.json
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: "pass (vitest 755 incl. 21 new; e2e full run 108 passed 2 failed (share VN-WEB-002, spacecraft VN-EXT-011: data-scene-ready timeouts under 4 workers, D-008), both pass alone; typecheck, prettier clean)"
commit: ba6a037
push: ok
notes:
  - User asked for 3-6 related tasks: inbox W-029..W-031 (session 38 chat) became VN-EXT-025..027 (revision J) and T-129..T-132, done together; T-123 moved back to NOW.
  - T-129 heliosphere layer (letter e) is on by default; links made before it open with it off. Shell sizes are published estimates, cited in src/core/heliosphere.ts and DATA_SOURCES; the axisymmetric model cannot follow the Voyagers' north-south asymmetry, so VN-EXT-025 now says within 10 percent.
  - T-130/T-132 data came from one hand-run SIMBAD TAP query (the CDS host answered 404; the Harvard mirror worked); not a pipeline step. Raw rows in testdata/simbad/neighbours.csv; the unit test checks data/neighbours.json against them. Gaia BH1 has no "Gaia BH1" alias in SIMBAD; it is Gaia DR3 4373465352415301632.
  - T-131 camera 3e16 km (970 pc), far plane 1e17 km, scale bar to 1e17 km with Sun-Proxima and Gaia BH1 marks; the scene skill was updated.
  - New shared DOM label board src/scene/labels/Deep.tsx for things beyond the planets (shells, named stars, BH1); mount layers before DeepLabelsLayer.
  - Known look: from the farthest camera Gaia BH1's ring can fall under the side panel (label still readable).
  - D-005 (camera VN-CAM-006 timing) left open. WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
  - Nightly v1.0.0-26-gba6a037 published at ba6a037 (run 47238445704 success; nightly.sh's watch hit GitHub API 502s twice, so the release was checked by hand: tag at HEAD, pre-release, SHA256SUMS, build.json, web and docs zips). A second Nightly run it started was still going at handoff.
  - LAN: http://192.168.1.166:8770/ (200).
open_defects_blocking: []
optimizations_applied: []
