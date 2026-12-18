schema: 1
from_session: 82
to_session: 83
completed: [T-251]
failed: []
next_task_id: T-252
next_task: "satellite passes (W-063): next passes for a place from the GP elements, sunlit and dark-sky test, magnitude"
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
tests: "pass (vitest 1286/1286; e2e ground.spec Chromium 3/3; typecheck, prettier). Full e2e matrix not re-run this session (usage limit)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - PLAN still needs T-252 promoted to Now (session 82 hit the usage limit before running the plan skill).
  - T-251 phone guide: WMM2025 in src/core/sky/wmm.ts (coefficients wmm2025.ts, checked vs testdata/wmm NOAA 100 test values); orientation and arrow math src/core/sky/orient.ts; PhoneGuide.tsx in the ground view behind a Phone guide button (Earth only). Declination uses today's date, not the sky's time. Screen roll is ignored (view stays horizon-up). Chromium now has DeviceOrientationEvent.requestPermission: e2e grants accelerometer, gyroscope, magnetometer.
  - T-194 skipped: needs-user (Yutu traverse table) still unmet.
  - Models (T-239): MRO uses source (C), MAVEN (B); axes chosen from rendered views of the built GLBs (+-x, +-y, +-z): MRO cells -y to the Sun, MAVEN dish and cells +y to the Sun, Dawn cells -z to the Sun, MESSENGER sunshade +x to the Sun, Ulysses dish +y to Earth (72.5 m wire antenna sets its scale).
  - Spacecraft list: byState (src/app/objects/search.ts) puts craft under Operating, Ended, Unclear headings, the same h4 style as moons under planets.
  - Local e2e: another project's vite preview (inkstem) held 4173 and the first full run tested it (197 fails); run with E2E_PORT=4190. Firefox's storage-state navigation fails locally even at HEAD (D-039); CI is green for Firefox.
open_defects_blocking: []
optimizations_applied: []
