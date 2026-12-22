schema: 1
from_session: 105
to_session: 106
completed: [T-277]
failed: []
next_task_id: T-297
next_task: "Fix D-051: the ephemeris refresh re-records its reference samples, then refresh the predicted spacecraft"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/ephem/refresh.ts
  - tools/ephem/check.ts
  - tools/ephem/refresh.test.ts
  - .github/workflows/refresh.yml
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-DAT-006, VN-DAT-010, VN-EPH-008)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1453/1453; typecheck, prettier; e2e chromium info, accuracy, a11y, mobile, budget, csp, offline, smoke, keyboard 40/40; not the full e2e suite; ephem:check not run, no ephemeris changed)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - D-051 (type:acc): both completed Ephemeris refresh runs failed at ephem:check, since F2 holds the old predictions; 8 spacecraft moved on 2026-12-21 (Psyche 1.7 million km in 2027). Log: gh api repos/YankeesSam/vastness/actions/jobs/156946939468/logs (gh run view --log prints nothing).
  - T-277: public/ephem/provenance.json is written with the manifest (a test compares them); refresh.json is empty until a refresh is merged, and the popover then says "none since it was retrieved".
  - The open pull request 1 (Feed refresh 2026-12-16) waits for the user's review.
  - docs/USER_GUIDE.md is just under the 2400-word cap of tests/docs.test.ts (VN-DOC-004); the next entry needs a trim elsewhere.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049..D-051 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
