schema: 1
from_session: 38
to_session: 39
completed: [T-122]
failed: []
next_task_id: T-123
next_task: "T-123 NASA Image and Video Library in the info panel (VN-EXT-021)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/net/polite.ts
  - tools/epic/
  - src/app/info/
  - data/catalog.json
  - docs/DATA_SOURCES.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: "pass (vitest 739 incl. 12 new; e2e first run 106 passed 2 failed (names lost to a filtered log; likely D-005-style timing), full rerun all passed; typecheck, prettier clean; gaia --offline rebuild byte-identical)"
commit: pending
push: pending
notes:
  - T-122: npm run gaia makes one ADQL request to the ESA Gaia TAP sync service (cached in .cache/gaia) and writes public/stars/gaia.bin (579 KB, 28,957 stars within 50 pc, parallax_over_error > 10, G < 15). Measured first: 372k within 100 pc, 48.8k within 50 pc.
  - Temperatures: GSP-Phot teff where given (45 percent), else the median of stars in the same 0.1 BP-RP bin; 474 without a colour are drawn white.
  - Camera MAX_DISTANCE_KM 1e11 -> 2e15 (65 pc) and FAR_KM 1e12 -> 1e16 so the neighbourhood can be seen; the scene skill was updated to match. The neighbourhood fades in from 2e10 km to 2e11 km from the Sun as the bright-star sky fades out (canvas data-gaia).
  - Found and fixed on the way: the Sun glow quad drew as a wedge more than about 1e12 km from the camera (interpolation); it is now held at 1e11 km on its line of sight, scaled to the same pixels.
  - The scale indicator bar still ends at 1e12 km; past that it sits at its right end, with the text still correct (158 light-years at the farthest). Widening it would need a VN-SCL-004 change.
  - D-005 (camera VN-CAM-006 timing) left open.
  - WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
open_defects_blocking: []
optimizations_applied: []
