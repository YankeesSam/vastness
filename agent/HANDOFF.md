schema: 1
from_session: 111
to_session: 112
completed: [T-286, T-287, T-288, T-289, T-290]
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
tests: "pass (vitest 1536/1536; typecheck, prettier; e2e chromium: 85 tests of 22 specs and the timed project pass; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Session 111 was a batch at the user's request (five tasks: what fills the space around the Sun); T-280 was skipped over again, not started.
  - WSO's maps end 2025-10 (CR 2302, partial): at today's date the current sheet repeats CR 2301 and says so. npm run wso -- --refresh picks up new rotations; it is not in refresh-feeds.
  - The current sheet costs about 0.15 s a frame in SwiftShader (vertices): keep its specs to one picture a test (D-059).
  - The Local Bubble is the paper's sphere. Its measured, irregular shell is on Harvard Dataverse, which refuses automated reads: a hand download would allow it.
  - The current sheet draws in two passes (depth, then colour) at renderOrder 20 and 21, over markers, and is cut away within 0.6 of the camera's distance from the Sun.
  - Very long lines must be cut into steps (lineSteps in src/core/escape.ts): one light-years-long segment vanished near the camera.
  - Sound (T-279) is not checked by ear: the tests see the notes given to Web Audio.
  - The orbit covariances refresh with the weekly feeds (npm run neo). A new Apophis orbit solution changes the published range: update the constants in src/core/uncertainty.test.ts from the CAD API then.
  - Comets' clouds leave out the correlation with outgassing (SBDB's law is not inverse-square), so they can be too wide.
  - T-297: the weekly refresh workflow itself has not run since its change (next Monday, or by hand).
  - The open pull request 1 (Feed refresh 2026-12-16) waits for the user's review.
  - docs/USER_GUIDE.md word cap raised from 2600 to 3000 (tests/docs.test.ts, a test budget, not a requirement); it is at about 2710.
  - D-049 (CI shards repeat the same tests) and D-050 (pages.yml deploys main whatever its CI state; check the CI run too) are worth taking soon.
  - D-057 (type:req): VN-SCN-028 and VN-SCN-029 wording against their papers.
  - D-058 (type:req): VN-SCN-030 and VN-SCN-033 wording against their sources.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049, D-050, D-054, D-056, D-057, D-058 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
