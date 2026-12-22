schema: 1
from_session: 103
to_session: 104
completed: [T-274, D-048]
failed: []
next_task_id: T-276
next_task: "Sun's wobble, scene (W-084): the path with the Sun's disc to scale (VN-SCN-024)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/scene/sun/SunGlow.tsx
  - src/scene/SceneView.tsx
  - src/core/share/fragment.ts
  - src/app/store/view.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-024 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1437/1437; typecheck, prettier; e2e chromium challenge, csp, smoke, a11y, help, share, poster, mobile; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - s103 closed with CI green on 7e96457 (run 50990139055, 22 min), nightly, vastness.page and LAN http://192.168.1.166:8770/ (200) at it. check-pages.sh ok does not prove CI passed (D-050): look at the CI run too.
  - D-048 (CI red on 5d906e9, e2e timeouts) fixed in the specs; D-049 (CI shards repeat the same tests) is worth taking before T-276, CI is at 32 min.
  - T-274: src/core/share/challenge.ts, src/app/share/ChallengePanel.tsx and ChallengeMaker.tsx. addressFragment (url-sync) keeps the question in the address; currentFragment (Share) is the view only. The embed does not ask the question; its link to the full app carries it.
  - T-276 needs the Sun relative to the barycentre over 1900-2100: check first whether public/ephem already stores it (the requirement says one more stored object, so it may need a pipeline run and the vastness-ephemeris skill).
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047, D-049, D-050 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
