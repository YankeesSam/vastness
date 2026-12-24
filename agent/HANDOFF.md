schema: 1
from_session: 112
to_session: 113
completed: [T-280, T-281, T-282, D-044, D-054]
failed: []
next_task_id: T-299
next_task: "fix D-049: CI e2e jobs each run different tests"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md
  - .github/workflows/ci.yml
  - playwright.config.ts
  - tests/ci.test.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-ACC-005)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1563/1563; typecheck, prettier; e2e chromium: 76 tests of the specs this session touches, mobile, ride and sound, and the timed project pass; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Session 112 was a batch at the user's request. Every feature task left in Next needs the user (T-296, T-194, T-259, T-272); T-299 and T-300 are the two medium CI defects, planned as tasks.
  - Sound (T-279, T-280) is not checked by ear, nor the speech by a real voice: the tests see the notes, directions and words handed to the browser.
  - Speech uses only English voices on the device (localService); others may send the text to a server (ADR-0005).
  - D-060 (type:req): VN-INF-024 leaves out L_G, 22 ms a year; the app counts it.
  - The feed refresh pull request 1 waited for the user's review at session 111.
  - docs/USER_GUIDE.md has a 3000 word cap (tests/docs.test.ts, a test budget, not a requirement).
  - Open defects: D-043, D-045..D-047, D-049, D-050, D-056..D-058, D-060.
  - WSO's maps end 2025-10 (CR 2302, partial): at today's date the current sheet repeats CR 2301 and says so. npm run wso -- --refresh picks up new rotations; it is not in refresh-feeds.
  - The current sheet costs about 0.15 s a frame in SwiftShader (vertices): keep its specs to one picture a test (D-059).
  - The Local Bubble is the paper's sphere. Its measured, irregular shell is on Harvard Dataverse, which refuses automated reads: a hand download would allow it.
  - The current sheet draws in two passes (depth, then colour) at renderOrder 20 and 21, over markers, and is cut away within 0.6 of the camera's distance from the Sun.
  - Very long lines must be cut into steps (lineSteps in src/core/escape.ts): one light-years-long segment vanished near the camera.
  - The orbit covariances refresh with the weekly feeds (npm run neo). A new Apophis orbit solution changes the published range: update the constants in src/core/uncertainty.test.ts from the CAD API then.
  - Comets' clouds leave out the correlation with outgassing (SBDB's law is not inverse-square), so they can be too wide.
  - T-297: the weekly refresh workflow itself has not run since its change (next Monday, or by hand).
  - D-057 (type:req): VN-SCN-028 and VN-SCN-029 wording against their papers.
  - D-058 (type:req): VN-SCN-030 and VN-SCN-033 wording against their sources.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
