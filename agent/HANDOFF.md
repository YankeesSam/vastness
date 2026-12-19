schema: 1
from_session: 92
to_session: 93
completed: [T-262]
failed: []
next_task_id: T-263
next_task: "flare classes (VN-EXT-034): NCEI GOES XRS event lists matched to DONKI flares; brightness by class (see D-006: DONKI FLR answers 404)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/donki/build.ts
  - tools/donki/parse.ts
  - docs/DATA_SOURCES.md (grep the DONKI row only)
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-EXT-034 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1356/1356; typecheck, prettier, nasaimages --check 159/0). e2e chromium images 3/3 (full suite not rerun; only the info panel's image condition changed)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-262: 37 objects gained NASA-made images (22 craft, satellites and hardware; 15 landing sites, many seen from LRO or HiRISE). The other 40 each have a reason in tools/nasaimages/wanted.ts EXCLUDED, listed by name in DATA_SOURCES; a test keeps the two in step.
  - Terms read 2026-12-19. ESA's site terms allow only personal, non-commercial copying, so its CC BY-SA 3.0 IGO items would need the user to approve share-alike. CNSA asks for written permission. ISRO allows reproduction with credit but names no licence. JAXA's policy page answered 403. These are left out pending the user (new T-296, needs-user).
  - Question for the user: may ESA CC BY-SA 3.0 IGO and ISRO "reproduce with acknowledgement" images ship (ADR-0006 change)? Answer in agent/WORKINGLIST.md.
  - Night-launch and wide space frames shrink under the 5 kB floor (near-black); replaced by daytime or close shots.
  - T-194, T-259 still needs-user. D-043, D-044 still open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
