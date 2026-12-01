schema: 1
from_session: 22
to_session: 23
completed: [T-097, T-113, T-112, T-087]
failed: []
next_task_id: T-114
next_task: "T-114 draw the major moons: load the 19 moons' files on demand, spheres and radii, Moons layer, add Charon"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - data/moons.json
  - src/app/assets/loader.ts
  - src/core/scale/mapping.ts
  - src/scene/bodies/Bodies.tsx
  - src/core/ephem/ephemeris.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, testdata, .cache, dist
tests: pass (vitest 580; e2e 74/74 with --workers=2, D-008 at the default 4; ephem:check 60/60; typecheck, prettier, check-deps, check-size 410 KB clean)
commit: 140b5e8
push: ok
notes:
  - Session 22 finished the batch an earlier session started (it stopped on the weekly limit). T-112 is its pipeline half only; the scene half is T-114, and the app does not load the moons yet. Charon is still missing from data/moons.json. T-087 is data only, no scene view.
  - LRO whole mission 2.13 MB, max 1.923 km, 0 misses (mixed parts, 5 s sub-minute rung). Cassini 733 KB and Galileo 387 KB with heliocentric cruise, 0 misses. D-007 closed.
  - The checker changed as well as the data - F2 samples in Cassini and Galileo cruise chunks are now about the Sun, the chunk's own centre, because Horizons' Sun-centred and planet-centred answers for those trajectories differ by 351-740 km (EPHEMERIS_FORMAT.md). No tolerance changed. Galileo steps about 640 km at its 1995-01-01 changeover for the same reason.
  - The earlier session's 19 moon id lookups briefly overlapped the running pipeline (two Horizons requests in flight, against the serial rule). Do not run check-ids during a pipeline run.
  - Moon spans are set by size - Mimas 2024-2030, Io and Enceladus 2020-2033, Iapetus 1900-2100. public/ephem is now 42 MB (was 22) and the manifest 142 KB gz (was 54), half of it moon file hashes; see T-114.
  - npm run ephem -- --only=<ids> --out=<dir> refits a few objects into a scratch folder (the full offline run takes about 70 min).
  - e2e/spacecraft-list.spec.ts expectations follow the data - LRO exact with a trail at 2026, Cassini drawn at 2000.
  - nightly 140b5e8-nightly ok; web app http://localhost:8770/ (200, Windows host); LAN http://192.168.1.166:8770/ 000 (D-009, probably Restart-Service iphlpsvc as administrator)
