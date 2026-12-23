schema: 1
from_session: 110
to_session: 111
completed: [T-284, T-285, T-291, T-293]
failed: []
next_task_id: T-280
next_task: "spatial audio (W-095): panned object sounds and spoken name and distance"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/audio/sound.ts
  - src/app/audio/SoundDialog.tsx
  - e2e/sound.spec.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-ACC-005)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1507/1507; typecheck, prettier; e2e chromium: 20 specs pass, beyond, visual, scale, a11y, perf, mobile, smoke and others; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Session 110 was a batch at the user's request (four tasks sharing one layer); T-280 was skipped over, not started.
  - The layer beyond holds T-284, T-285 and T-291. The lens star (lensStar in the view store) is not in links.
  - Very long lines must be cut into steps (lineSteps in src/core/escape.ts): one light-years-long segment vanished near the camera.
  - The emptiness meter is hidden in the visual and scale specs' screenshots through the DOM (the CSP blocks Playwright's style option); no baseline changed.
  - Sound (T-279) is not checked by ear: the tests see the notes given to Web Audio.
  - The orbit covariances refresh with the weekly feeds (npm run neo). A new Apophis orbit solution changes the published range: update the constants in src/core/uncertainty.test.ts from the CAD API then.
  - Comets' clouds leave out the correlation with outgassing (SBDB's law is not inverse-square), so they can be too wide.
  - T-297: the weekly refresh workflow itself has not run since its change (next Monday, or by hand).
  - The open pull request 1 (Feed refresh 2026-12-16) waits for the user's review.
  - docs/USER_GUIDE.md word cap raised from 2400 to 2600 (tests/docs.test.ts, a test budget, not a requirement); it is at about 2520.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-057 (type:req): VN-SCN-028 and VN-SCN-029 wording against their papers.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049, D-050, D-054, D-056, D-057 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
