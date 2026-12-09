schema: 1
from_session: 64
to_session: 65
completed: [T-133]
failed: []
next_task_id: T-166
next_task: "T-166 9P/Tempel 1: Horizons turns it with di_tempel1_v02.tpc's pole and rate but W0 = 180.984 (71.646 deg below the kernel); find where that meridian comes from (Chesley et al. 2013 Icarus, or ask SSD) and check the shape's frame (Thomas et al. 2013) agrees before taking it; then SMALL_IDS in tools/rotation/pck.ts and the shape in tools/shapes"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/rotation/pck.ts
  - data/rotation.json
  - src/core/rotation.test.ts
  - tools/shapes/parse.test.ts
  - .claude/skills/vastness-ephemeris/SKILL.md
  - .claude/skills/vastness-scene/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-SCN-009, VN-EXT-024 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/neighbours.json, data/shapes.json (generated or long)
tests: "pass (vitest 1030/1030; typecheck, prettier clean; e2e 171/171 chromium + firefox (E2E_PORT=4391))"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Web app on the LAN: http://192.168.1.166:8770/ (200); nightly v1.0.0-112-g4281781-nightly ok.
  - T-133: AMDA answers HAPI 1405 (HTTP 400) to any request reaching outside the dataset's /info startDate..stopDate, even by seconds; servers with `clamp: true` (amda) have requests trimmed to that range (parse.ts withinInfo). Not applied to CDAWeb or PDS PPI (Galileo cruise's /info range is a single instant).
  - AMDA fetch 2026-12-09: ~320 requests of 30 days, no errors, cache +249 MB (.cache/hapi now 569 MB). A span with no data comes back as two -1e31 fill rows.
  - Juno's Earth flyby (2013-10-09) is not in the calibrated cruise data: the event shows over a gap.
  - The Rosetta outboard sensor (ros-magob-rsmp) matches the inboard one within ~1 nT at perihelion; inboard kept as the task named.
  - T-047 still needs-user (Actions may create pull requests); skipped.
  - e2e: run `E2E_PORT=4391 npm run e2e` if ~/Development/inkstem holds 4173.
open_defects_blocking: []
optimizations_applied: []
