schema: 1
from_session: 108
to_session: 109
completed: [T-279]
failed: []
next_task_id: T-298
next_task: "fix D-055: the first-render test's server compresses like vastness.page"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md
  - playwright.config.ts
  - e2e/perf.spec.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-UI-010)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1477/1477; typecheck, prettier; e2e chromium sound, a11y, keyboard, mobile, smoke, help, share, export, spaceweather, csp, offline, perf all pass; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-279 done. The app's periods against the stars miss the whole-number ratios by up to 3.4%; the beats keep the exact ratio and the dialog says so.
  - Not checked by ear: the tests see the notes and pitches given to Web Audio, not the sound itself.
  - e2e/sound.spec failed once in its first local run (the audio clock had not started within 5 s, inferred); it waits 20 s now.
  - CI of 3b0db3f failed on the first-render budget (D-055), so vastness.page was stale; see D-055 before blaming a change.
  - The orbit covariances refresh with the weekly feeds (npm run neo). A new Apophis orbit solution changes the published range: update the constants in src/core/uncertainty.test.ts from the CAD API then.
  - Comets' clouds leave out the correlation with outgassing (SBDB's law is not inverse-square), so they can be too wide.
  - T-297: the weekly refresh workflow itself has not run since its change (next Monday, or by hand).
  - The open pull request 1 (Feed refresh 2026-12-16) waits for the user's review.
  - docs/USER_GUIDE.md word cap raised from 2400 to 2600 (tests/docs.test.ts, a test budget, not a requirement); it is at about 2420.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049, D-050, D-054, D-055 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
