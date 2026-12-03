schema: 1
from_session: 36
to_session: 37
completed: [T-120]
failed: []
next_task_id: T-121
next_task: "T-121 JPL Sentry, Scout and Fireball at build time (VN-EXT-019)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/neo/parse.ts
  - tools/neo/build.ts
  - tools/neo/parse.test.ts
  - src/scene/spaceweather/Aurora.tsx
  - src/scene/SceneView.tsx
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: "pass (vitest 716 incl. 4 new; e2e 112/113 with --workers=1, the one failure [timed] camera VN-CAM-006, D-005 as before; typecheck, prettier clean; swpc --offline rebuild byte-identical)"
commit: pending
push: pending
notes:
  - T-120: OVATION is fetched as the 4th SWPC request in npm run swpc (budget 4) and written to public/spaceweather/ovation.json; rows whose max is under AURORA_MIN (5 percent, src/core/spaceweather/types.ts) are dropped and droppedMax recorded.
  - AURORA_MIN lives in types.ts because tools run under node strip-types, which needs explicit .ts imports; aurora.ts imports cme without an extension.
  - Served span is observed..forecast (about 75 min): the shipped map shows at 2026-12-03T13:00Z..14:14Z only; a --refresh moves it.
  - Aurora shell = Earth's catalogue radius + 110 km, scaled with Earth's drawn radius; shown with layers bodies + spaceweather; canvas data-aurora = forecast time while drawn.
  - Checked geography: the oval peaks at 67 N over 100 W and 76 N over 15 E (offset toward the geomagnetic pole), as the screenshot shows.
  - Next is T-121 (first P1 in Next); the P2 user items T-125..T-127 sit above it in Next.
  - WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
open_defects_blocking: []
optimizations_applied: []
