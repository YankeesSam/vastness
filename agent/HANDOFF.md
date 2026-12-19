schema: 1
from_session: 96
to_session: 97
completed: [T-266]
failed: []
next_task_id: T-267
next_task: "Magnetospheres core (W-069): Shue 1998 magnetopause and bow shock from the measured solar wind; standoff about 11 RE quiet, under 7 RE on 2024-05-10 (VN-SCN-020)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/core/spaceweather/l1.ts (the measured solar wind at L1)
  - src/core/spaceweather/types.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-020 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1391/1391; typecheck, prettier). e2e chromium textures 14/14 (full suite not rerun)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-266: tools/textures/opal.ts (npm run opal; -- --offline from .cache/opal) builds 43 maps in public/textures/opal, listed in data/opal.json. Terms: MAST says the OPAL HLSP is CC BY 4.0; OPAL acknowledgement in About and DATA_SOURCES.
  - MAST's firewall drops requests whose User-Agent holds a URL (socket closed); the tool sends "vastness-opal-fetch". tools/topo/build.ts download() takes an optional userAgent. MAST also returns 503 under load; list/download retry after 10 and 60 s.
  - Layout per map from its readme (left/right edge wording); planetographic latitude converted with the readme radii. Checked by eye: Jupiter 2016 Great Red Spot at 247 W, -20 (centric); Uranus north cap on top.
  - App: src/scene/bodies/opal.ts opalMapAt (year shown, else nearest year, later on ties) drawn over the base map with withDailyBlend (black = base map); canvas data-opal "599:2016".
  - New D-045 (low): colour jump where OPAL meets the base map (Neptune most). Still needs-user: T-296, T-194, T-259. D-043, D-044 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
