schema: 1
from_session: 77
to_session: 78
completed: [T-232, T-233, T-235, T-236, T-237, T-245]
failed: []
next_task_id: T-238
next_task: "missing missions, pipeline (W-048): catalog entries, check-ids, npm run ephem (Horizons, serial and cached)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - data/catalog.json
  - tools/ephem/check-ids.ts
  - src/core/catalog/schema.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1198/1198; e2e 194/194 in 5 of 5 full runs; typecheck, prettier clean)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Batch at the user's request ("at least 5"): T-232, T-233, T-235, T-236, T-237, T-245; D-024 and D-019 closed.
  - D-024 cause: expect() poll intervals (100/250/500/1000 ms) turned a 1.9 s first frame into 2.9 s; VN-PRF-004 is timed in the page now (1.31..1.33 s). A fresh-browser and a warm-up attempt were tried first and dropped.
  - needs-user (T-237): add the repository secret NASA_API_KEY (Settings > Secrets > Actions) or DONKI is the failed feed in each weekly feed refresh; the other feeds still run.
  - The feed workflow keeps .cache with actions/cache@v6 (latest release checked 2026-12-14); its first run fetches every feed's history (DONKI ~600 requests, about 15 minutes).
  - T-245 events core: eclipse greatest times land 34..46 s from NASA's; T-246 (events panel) builds on src/core/events.ts (findEvents, loadWindow, positionsFrom, stepEvent).
  - T-238 needs network to ssd.jpl.nasa.gov (pipeline only, ADR-0002).
open_defects_blocking: []
optimizations_applied: []
