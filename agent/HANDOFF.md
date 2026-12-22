schema: 1
from_session: 101
to_session: 102
completed: [T-271]
failed: []
next_task_id: T-273
next_task: "Embed mode (W-078): ?embed=1 minimal UI, CSP frame-ancestors decided and tested (VN-WEB-007)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/shell/Shell.tsx
  - src/app/testparams.ts
  - index.html
  - e2e/csp.spec.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-WEB-007 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1423/1423; typecheck, prettier; e2e chromium exoplanets, habitable, neighbours, a11y, presets, camera, budget, tour 19/19)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-271: src/core/exosystem.ts + src/scene/stars/ExoSystem.tsx, shown while the target is a host (no layer switch, survives a pan). Flights to hosts now frame the system, not the star's disc (Controls.tsx arrivalDistance). The comparison sits beside at the same scale; for small systems it is off screen on arrival, zoom out. Orbits are circles parallel to the ecliptic (orientations unknown; eccentricity shipped, not drawn). Star-field hosts have no zone (no luminosity).
  - D-047 (type:req): VN-SCN-022 says 1.67 AU, the paper says 1.70; the requirement wording wants a fix through the inbox.
  - USER_GUIDE sits at 2199 words, cap under 2200 (tests/docs.test.ts); any new entry must trim others.
  - Still needs-user: T-296, T-194, T-259, T-272. D-043..D-047 open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
