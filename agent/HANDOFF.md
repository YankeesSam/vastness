schema: 1
from_session: 81
to_session: 82
completed: [T-239]
failed: []
next_task_id: T-251
next_task: "phone sky guide (W-061): DeviceOrientation with permission, WMM declination, calibrate step, off-screen arrows; HTTPS note on the LAN"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/sky/GroundView.tsx
  - src/app/sky/PlacePicker.tsx
  - src/core/sky/ground.ts
  - src/core/sky/localsky.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1274/1274; e2e Chromium 186/186, Firefox 11 fail locally only (D-039), 7 did not run (WebKit libs); typecheck, prettier, check-deps, models --check 23 ok)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-194 skipped: needs-user (Yutu traverse table) still unmet.
  - Models (T-239): MRO uses source (C), MAVEN (B); axes chosen from rendered views of the built GLBs (+-x, +-y, +-z): MRO cells -y to the Sun, MAVEN dish and cells +y to the Sun, Dawn cells -z to the Sun, MESSENGER sunshade +x to the Sun, Ulysses dish +y to Earth (72.5 m wire antenna sets its scale).
  - Spacecraft list: byState (src/app/objects/search.ts) puts craft under Operating, Ended, Unclear headings, the same h4 style as moons under planets.
  - Local e2e: another project's vite preview (inkstem) held 4173 and the first full run tested it (197 fails); run with E2E_PORT=4190. Firefox's storage-state navigation fails locally even at HEAD (D-039); CI is green for Firefox.
open_defects_blocking: []
optimizations_applied: []
