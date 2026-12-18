schema: 1
from_session: 83
to_session: 84
completed: [T-252]
failed: []
next_task_id: T-260
next_task: "export (W-059): high-resolution PNG screenshot and a MediaRecorder time-lapse with credits"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/share/Share.tsx
  - src/app/share/Share.test.tsx
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1299/1299; e2e Chromium 188/188; typecheck, prettier). Firefox and WebKit left to CI."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - D-040 (s83, first): main CI was red after T-251. ground.spec VN-UI-007 dispatched one orientation event before PhoneGuide's effect attached the listener; it now re-dispatches inside the poll. spaceweather.spec VN-EXT-009 four-view test ran past 240 s on a slow runner; all four shots now decode in one blank page, timeout 360 s.
  - T-252 passes: src/core/sgp4/passes.ts. TEME to Earth-fixed by IAU-82 GMST (UT1 = UTC, no polar motion), WGS84 site, geometric altitudes (no refraction, as Skyfield's altaz). Sun from the AA low-precision formula (within 0.1 deg of DE421 at every pass). Sunlit: line to the Sun misses a 6378.137 km sphere. Dark: Sun below -6 deg. Magnitude: standard mag at 1000 km half lit (ISS -1.8, Tiangong -0.8, Hubble 2.2; rough, observers' convention) + 5 log r + Lambert phase.
  - Reference: testdata/passes/make_reference.py (Skyfield 1.55 in a scratch venv, DE421 downloaded from NAIF, not committed). elements.json is a fixed copy so data/satellites.json refreshes do not move the test. The PassesPanel e2e takes its time from the shipped ISS epoch (D-037 rule).
  - PassesPanel lives in src/app/info but is shown in the ground view (Earth only, "Satellite passes" button) because the place is there and stays in the tab. The search reruns every 6 simulated hours (about 0.1 to 0.3 s each).
  - T-194 skipped: needs-user (Yutu traverse table) still unmet.
  - Local e2e: run with E2E_PORT=4190 (inkstem may hold 4173). Firefox's storage-state navigation fails locally even at HEAD (D-039); CI is green for Firefox.
open_defects_blocking: []
optimizations_applied: []
