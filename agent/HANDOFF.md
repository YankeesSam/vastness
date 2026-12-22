schema: 1
from_session: 104
to_session: 105
completed: [T-276]
failed: []
next_task_id: T-277
next_task: "Where a number comes from (W-091): provenance popover per read-out (VN-INF-023)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/info/InfoPanel.tsx
  - src/core/readouts.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-INF-023 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1443/1443; typecheck, prettier; e2e chromium wobble, habitable, a11y, budget, csp, help, mobile, share, smoke 35/35; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-276: src/core/wobble.ts, src/scene/sun/Wobble.tsx. The path and cross are shrunk toward the camera to come in front of the Sun's sphere without moving on screen; planets nearer still hide them. The scene stays heliocentric, so the path moves and the Sun does not.
  - docs/USER_GUIDE.md is just under the 2400-word cap of tests/docs.test.ts (VN-DOC-004); the next entry needs a trim elsewhere.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049, D-050 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
