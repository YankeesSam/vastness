schema: 1
from_session: 29
to_session: 30
completed: [T-082]
failed: []
next_task_id: T-083
next_task: "T-083 v1.0.0: tag, release notes, accuracy summary, licence final"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - docs/ROADMAP.md
  - scripts/nightly.sh
  - .github/workflows/nightly.yml
  - tests/docs.test.ts
  - NOTICE
  - README.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist
tests: pass (vitest 690; e2e 93/93 with --workers=2; typecheck, prettier, check-deps, check-size 434 KB clean; ephem:check not run, no ephemeris change)
commit: pending
push: pending
notes:
  - T-082: docs/USER_GUIDE.md is the one source; the app imports it with ?raw into a lazy chunk and renders a small Markdown subset as elements (no HTML). Keep the guide's headings and layer names in step with the app: tests/docs.test.ts fails when a side panel section or layer is missing from it.
  - Menu items now move focus back to the Menu button before acting, so dialogs opened from the menu (guide, shortcuts, About) return focus there.
  - CI was red at session start (f7b23b9) from D-005: the reduced-motion cut to Mars took 1550 ms against 1.5 s on the runner. Low severity; the user had said to revisit it later. Recorded on D-005 and left unchanged (no tolerance change without the user).
  - T-083: the M8 exit criteria also need a custom domain (T-080, needs-user OI-2). Ask the user before pushing a public v1.0.0 tag while T-080 is open.
open_defects_blocking: []
optimizations_applied: []
