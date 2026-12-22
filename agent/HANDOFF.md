schema: 1
from_session: 106
to_session: 107
completed: [T-297]
failed: []
next_task_id: T-278
next_task: "uncertainty clouds (W-092): SBDB covariance sampling, two-body propagation, point cloud"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md
  - tools/neo/
  - src/scene/neo/
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-026)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1456/1456; typecheck, prettier; ephem:check 120/120; e2e chromium accuracy, info, share, smoke 15/15; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - FIRST: session 106 stopped at the usage limit after the push. Not done: build smoke, scripts/nightly.sh, scripts/check-pages.sh --wait, scripts/deploy-web.sh. Check CI on HEAD, then run them.
  - D-052: CI was red on caeec44 (share.spec, slow runner inferred); fix pushed, close it when CI is green.
  - T-297: the refresh now also writes testdata/reference and the docs/DATA_SOURCES.md date; the weekly workflow itself has not run since the change (next Monday, or by hand).
  - The open pull request 1 (Feed refresh 2026-12-16) waits for the user's review.
  - docs/USER_GUIDE.md is just under the 2400-word cap of tests/docs.test.ts (VN-DOC-004); the next entry needs a trim elsewhere.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049, D-050, D-052 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
