schema: 1
from_session: 25
to_session: 26
completed: [T-106]
failed: []
next_task_id: T-059
next_task: "T-059 overlay engine for \"How vast is it?\": steps drive camera, time and layers; skip; keyboard"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/App.tsx
  - src/app/store/view.ts
  - src/app/keys
  - src/core/camera
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, testdata, .cache, dist
tests: pass (vitest 630; e2e 83/83 with --workers=2; typecheck, prettier, check-deps, check-size 426 KB clean; ephem:check not run, no ephemeris change)
commit: 8a84c32
push: ok
notes:
  - T-106 wired Voyager 1 and 2 only (NAIF whole-mission "super" CKs, 17 and 31 MB). Other missions' public C-kernels are in data/attitude.json candidates with what stands in the way (size, spinners, despun sections); each needs its model-to-body turn checked like Voyager's.
  - Voyager model axes vs bus frame: dish +Y = bus -Z (HGA), RTG cylinders on model +Z = bus -Y, scan platform model -Z = bus +Y (PDS VG1HOST.CAT; model geometry inspected). A test confirms the antenna points at Earth (from Horizons) within 0.5 deg at 4 dates (measured 0.04 to 0.22).
  - Reference values: tools/spice/reference.py (spiceypy, CSPICE N0067) run by hand in a venv; not a dependency. Kernels cached in .cache/spice; `npm run attitude -- --offline` rebuilds byte-identically, `-- --check` verifies.
  - Gaps between C-kernel segments are not interpolated (NAIF's comment leaves that to the user): the model takes the conventional attitude there, and the info panel says so.
  - T-047 (needs-user) skipped - Settings > Actions > "Allow GitHub Actions to create pull requests".
  - nightly 04feb4b-nightly ok; web app LAN http://192.168.1.166:8770/ (200) and http://localhost:8770/ (200).
  - Milestone set to M5 to match T-059, the first open P0 (M7 has only T-076 P1 left).
