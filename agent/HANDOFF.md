schema: 1
from_session: 28
to_session: 29
completed: [T-088, T-110, T-109]
failed: []
next_task_id: T-082
next_task: "T-082 user guide and Help menu"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/shell/Shell.tsx
  - tests/docs.test.ts
  - docs/DATA_SOURCES.md
  - src/app/tour/Tour.tsx
  - src/app/keys/HelpDialog.tsx
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist
tests: pass (vitest 683; e2e 92/92 with --workers=2; typecheck, prettier, check-deps, check-size 433 KB clean; offline rebuild of public/dsn and public/insitu byte-identical; ephem:check not run, no ephemeris change)
commit: 630cea4
push: ok
notes:
  - User asked for 3-6 tasks in one area; chose the M9 spacecraft-signal cluster (T-088, T-110, T-109) over the NOW T-082 (docs, different area). T-082 is NOW again.
  - T-088: light-time solved both ways from Horizons positions (Earth centre for the antenna, <= 0.02 s); "Each leg in 10 s" is the scaled mode. Voyager 1 on 2026-01-01 23 h 33 m each way.
  - T-110: DSN Now snapshot 2026-12-02T16:23Z (`npm run dsn -- --refresh` for a new one). DSN Now states no terms; credited NASA/JPL-Caltech (DATA_SOURCES row). Links drawn only within 1 h of the snapshot. Complexes use the IAU Earth rotation (<= 0.5 deg vs GMST, precession; tested).
  - T-109: V1 cosmic-ray (CRS >130 MeV) daily means were too noisy to show the heliopause honestly, so the plots are field, LECP low-energy protons, speed and density. V1 plasma ends 1980 (instrument failed).
  - T-109: bins are UTC days; mapping them to TDB by a fixed 86400 s step put labels a day early after 23 leap seconds; fixed and tested.
  - New layer letter r (DSN) in the fragment; new runtime data public/dsn and public/insitu (loaded on demand, both in .prettierignore).
  - nightly 235133b-nightly ok (verified by hand, then by the fixed script, D-013); web app LAN http://192.168.1.166:8770/ (200), localhost 200.
open_defects_blocking: []
optimizations_applied: []
