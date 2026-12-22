schema: 1
from_session: 107
to_session: 108
completed: []
failed: []
next_task_id: T-279
next_task: "sonification (W-094): resonance rhythms and solar wind tone, Web Audio"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md
  - src/app/
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-UI-010)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1466/1466; typecheck, prettier; e2e chromium uncertainty, hazard, smoke, share, info, wobble, comets 20/20; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-278 landed but stays open as needs-user: D-053, the wording of VN-SCN-026's Apophis clause (two-body is 5% over the published 2029 uncertainty). Everything else is done and tested.
  - The orbit covariances refresh with the weekly feeds (npm run neo). A new Apophis orbit solution changes the published range: update the constants in src/core/uncertainty.test.ts from the CAD API then.
  - Comets' clouds leave out the correlation with outgassing (SBDB's law is not inverse-square), so they can be too wide.
  - T-297: the weekly refresh workflow itself has not run since its change (next Monday, or by hand).
  - The open pull request 1 (Feed refresh 2026-12-16) waits for the user's review.
  - docs/USER_GUIDE.md is just under the 2400-word cap of tests/docs.test.ts (VN-DOC-004); the next entry needs a trim elsewhere.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272, T-278. D-043..D-047, D-049, D-050, D-053 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
