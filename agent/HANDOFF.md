schema: 1
from_session: 90
to_session: 91
completed: [T-258]
failed: []
next_task_id: T-261
next_task: "printable scale strip (VN-WEB-009): an SVG of the planets' distances from the Sun on the date shown, scaled to a chosen paper length, to download"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/share/
  - src/core/walk.ts
  - src/app/walk/Walk.tsx
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-WEB-009 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1347/1347; typecheck, prettier, check-deps). e2e chromium full suite 197/197."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-258: the Voyager bus C-kernel has no scan platform; the cameras' only public pointing is NAIF's QMW encounter kernels (type 1, one pointing per narrow-angle image at Jupiter and Saturn, none at Uranus or Neptune). Each image's pointing holds 600 s (CKGP tolerance); between images the ride keeps the last one and the panel names the nearest image.
  - CSPICE reference: tools/spice/reference_ride.py with spiceypy in a scratch venv (not a dependency); kernels fetched politely, cached in .cache/spice by `npm run attitude`.
  - D-044 (low): riding, the view-width readout and SunGlow/L1 sizing still assume the orbit camera and 50° field.
  - T-194 skipped: needs-user (Yutu traverse table) still unmet. T-259 skipped: its stories need the user's review. D-043 still open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
