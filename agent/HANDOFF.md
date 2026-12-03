schema: 1
from_session: 35
to_session: 36
completed: [T-119]
failed: []
next_task_id: T-120
next_task: "T-120 SWPC OVATION aurora ovals on the rotating Earth (VN-EXT-018)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/swpc/parse.ts
  - tools/swpc/build.ts
  - src/scene/bodies/daily.ts
  - src/scene/bodies/Bodies.tsx
  - src/scene/spaceweather/Storms.tsx
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: "pass (vitest 716; e2e 111/112 with --workers=1, the one failure [timed] camera VN-CAM-006 at 1625 ms, also 1709 ms on clean main 541cc32: D-005; typecheck, prettier clean; epic --check 138 images 0 problems; offline rebuild byte-identical)"
commit: 433ca03
push: ok
notes:
  - T-119 pattern: tools/epic mirrors tools/gibs; images resized by Playwright Chromium canvas like tools/topo (no image library); deterministic on the same Chromium.
  - EPIC lists some days (2017-09-12, 2017-09-13) in api/natural/all whose day list is empty; the build tries the next nearest listed day within 5 days.
  - EPIC day lists and the all list are cached forever in .cache/epic; pass a refresh to pick up newer days.
  - The panel image is a plain own-origin <img> (relative earth/epic/...), no fetch; caption gives UTC capture time and "N days/months/years before/after the time shown".
  - D-005 (VN-CAM-006 1.5 s bound) failed every full local run this session; it is environmental, not T-119.
  - vitest ephemeris.perf VN-EPH-005 failed once in the full run, passed alone (D-012/D-014 family).
  - Nightly v1.0.0-17-g433ca03-nightly ok; LAN web app http://192.168.1.166:8770/ (200).
  - WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
open_defects_blocking: []
optimizations_applied: []
