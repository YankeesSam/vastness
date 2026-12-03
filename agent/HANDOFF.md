schema: 1
from_session: 37
to_session: 38
completed: [T-121]
failed: []
next_task_id: T-122
next_task: "T-122 Gaia DR3 cut-down neighbourhood (VN-EXT-020)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/neo/hazard.ts
  - tools/net/polite.ts
  - src/scene/stars/
  - src/scene/neo/Hazard.tsx
  - src/scene/SceneView.tsx
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: "pass (vitest 727 incl. 11 new; e2e 114/114 with --workers=1 incl. new hazard.spec.ts; typecheck, prettier clean; neo --offline rebuild byte-identical)"
commit: COMMIT_SHA
push: ok
notes:
  - T-121: npm run neo now also writes public/neo/hazard.json (166 KB): Sentry top 100 of 2265 by ps_cum (data/neo.json sentry_max), 71 Scout objects each with one sampled orbit (scout.api orbits=1 n-orbits=1; sample 0 is not a nominal orbit, panel says so), 888 of 1074 fireballs with a location.
  - Sentry returns "NaN" for values it did not compute (v_inf of 2006 RH120): parsed as null.
  - Layer "hazard", share letter i, off by default; canvas data-hazard = "fireballs:orbits" drawn.
  - Scout ellipses are drawn sun-centred in float32 (as the small-body cloud): about 10 km precision, fine for uncertain orbits; near Earth they read as straight lines across the view.
  - Scout and Sentry are volatile; the cache key is the URL, so a refresh needs .cache/neo cleared for those URLs.
  - D-005 (camera VN-CAM-006 timing) passed this run; left open.
  - WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
open_defects_blocking: []
optimizations_applied: []
