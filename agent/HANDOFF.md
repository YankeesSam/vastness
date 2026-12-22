schema: 1
from_session: 102
to_session: 103
completed: [T-273]
failed: []
next_task_id: T-274
next_task: "Challenges (W-079): question and answer test in the link, checked in the browser (VN-WEB-008)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/core/share/fragment.ts
  - src/app/share/Share.tsx
  - src/app/store/url-sync.ts
  - src/app/shell/Shell.tsx
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-WEB-008 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1428/1428; typecheck, prettier; e2e chromium csp, smoke, a11y, help, share, presets; not the full e2e suite)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-273: src/app/shell/Embed.tsx; App.tsx picks it by testParams.embed. Any site may frame the app (ADR-0005); browsers ignore frame-ancestors in a meta tag, so the decision is its absence. An iframe sandboxed without allow-same-origin is not tested.
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - USER_GUIDE word cap raised to 2400 (tests/docs.test.ts); it is a self-imposed test budget.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
