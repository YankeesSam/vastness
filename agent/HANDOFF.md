schema: 1
from_session: 32
to_session: 33
completed: [T-076]
failed: []
next_task_id: T-128
next_task: "T-128 fix D-018: menu dialogs (About etc.) cannot be closed (sev high, user W-028); then T-124 comets"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - agent/DEFECTS.md
  - src/app/shell/Shell.tsx
  - src/app/about/About.tsx
  - e2e/help.spec.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: pass (vitest 698; e2e local 98/98; CI 6f9875a green, 103 incl. Firefox 5 and WebKit 5; typecheck, prettier clean)
commit: 3dcca0b
push: ok
notes:
  - Inbox: W-018..W-023 (session 32 chat, GIBS..NASA images) already filed as T-118..T-123 / VN-EXT-016..021; W-024..W-027 filed: D-015/T-124 (comets), VN-EXT-022/T-125 (storm look), VN-EXT-023/T-126 (moon textures, topography), VN-EXT-024/T-127 (shape models); REQUIREMENTS rev I.
  - D-015 reproduced in the dev build: focused Tsuchinshan-ATLAS (2024-10-10) and Halley show label, trail and tail lines only; nothing at the position.
  - WebKit is skipped locally: WSL lacks its system libraries. User, once: `sudo npx playwright install-deps webkit` (then the config adds it automatically). CI installs it --with-deps; first CI run (47025131675) passed WebKit 5/5 but failed Firefox 2 specs (D-016, no WebGL without a display); fixed by xvfb-run in ci.yml. Then D-017 (timed specs ran beside the matrix; VN-CAM-006 over 1.5 s): timed now waits for every project.
  - The first full `npm test` had 1 failure (name not captured, the dev server and Firefox were running); the rerun was 698/698. Likely D-014/D-012 load flake.
  - M7 is done; milestone M9.
open_defects_blocking: []
optimizations_applied: []
