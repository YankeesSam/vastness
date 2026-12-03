schema: 1
from_session: 33
to_session: 34
completed: [T-128, T-124]
failed: []
next_task_id: T-118
next_task: "T-118 NASA GIBS daily true-colour Earth (build-time sparse series, nearest-date texture, terms and credit)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - docs/DATA_SOURCES.md
  - src/scene/bodies/Bodies.tsx
  - data/textures.json
  - tools/textures/
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: pass (vitest 700; e2e local 109/109; typecheck, prettier clean)
commit: cee31c1
push: pending
notes:
  - Batch of the two open user-reported UI defects: D-018 (T-128) and D-015 (T-124).
  - D-018 root cause: Shell.module.css .shell is pointer-events: none; About.module.css .backdrop (shared by About, HelpDialog, UserGuide) inherited it, so Close/backdrop clicks hit the canvas; Escape worked. Any new overlay inside .shell must set pointer-events: auto.
  - T-124: catalog radius_km now allowed on comets (schema); 7 comets have published radii (DATA_SOURCES row "Vastness (this project)"); SmallBodies draws comet nuclei when the comets layer is on or the comet is selected or targeted; Tails.tsx adds coma sprites (data-comet-comae lists them). testparams ?cam= accepts any catalog ID.
  - Next P1 order after T-118: T-119..T-123; P2 T-125..T-127 were ahead in the list but are P2.
  - WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
open_defects_blocking: []
optimizations_applied: []
