schema: 1
from_session: 89
to_session: 90
completed: [T-295]
failed: []
next_task_id: T-258
next_task: "ride along (VN-CAM-007): camera on a spacecraft along an instrument boresight, with the instrument's field of view drawn from its public SPICE IK kernel; outside the attitude span the option says why"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/scene/spacecraft/attitude.ts
  - src/scene/spacecraft/coverage.ts
  - tools/spice/kernel.ts
  - tools/spice/ck.ts
  - src/core/camera/orbit.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-CAM-007 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1331/1331; typecheck, prettier, check-deps). e2e chromium full suite 194 passed, 1 failed under load (exoplanets VN-EXT-014), passed on rerun alone; gaia 2/2."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-295: one polite re-fetch of the Gaia DR3 query with pmra, pmdec, radial_velocity (new .cache/gaia entry, retrieved 2026-12-19; 25,823 of 28,957 stars have an RV). Positions, magnitudes and temperatures are byte-identical to v1. gaia.bin v2: stride 8 (velocity pc/yr ecliptic J2000), positions at J2016.0 (GAIA_EPOCH_YEARS 16), 927 kB (was 579 kB).
  - Gaia.tsx re-places the neighbours when the rounded star epoch changes, only while they are shown; the canvas carries data-gaia-epoch. A star without an RV moves across the sky only.
  - The old parse.test fixture's Proxima bp_rp/teff (3.8210106, 3071.2) never matched the archive (3.8045802, 2829.3542 in both the old and new cache); fixed to the archive row, and Barnard's Star's row added.
  - T-258 needs the IK kernels for the chosen craft fetched through tools/spice (polite, cached); pick a craft whose CK is already in public/attitude.
  - T-194 skipped: needs-user (Yutu traverse table) still unmet. D-043 (low, grey wash near Earth in exaggerated scale) still open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
