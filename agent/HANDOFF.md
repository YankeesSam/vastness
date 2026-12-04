schema: 1
from_session: 40
to_session: 41
completed: [T-115, T-116, T-117]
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
tests: "pass (vitest 760 incl. 5 new, all pass; 1 unhandled worker RPC timeout also at HEAD before this session, D-020; e2e full run 110 passed 1 failed (share VN-WEB-002 data-scene-ready timeout under load, D-008), passes alone; typecheck, prettier clean)"
commit: 902c51b
push: ok
notes:
  - User asked for 3-6 related tasks: the in-situ trio T-115 (Pioneer 10, 11), T-116 (Cassini, New Horizons), T-117 (more HAPI servers). T-123 stays NOW.
  - data/insitu.json now has `servers` (cdaweb HAPI 2, pds-ppi HAPI 3, amda HAPI 2); entries take server, credit, chunk_days, `more` (extra datasets into the same series) and per-series drop_zero. The three earlier files rebuild byte-identical.
  - Cassini is cruise only (CDAWeb has no Saturn years; PDS PPI's whole-mission 1-min MAG answered HTTP 500) and its dataset has a gap over the Jupiter closest approach. COHOWeb leaves out the Pioneer encounters.
  - Galileo ships cruise only (PDS PPI): its Jupiter survey is cut off by the server at ~8 MB/100 s per response, split to T-135. AMDA answered 503 twice: Juno and Rosetta split to T-133.
  - User mid-session request W-032 (Oort cloud as more than a sphere) logged as VN-EXT-028 (revision K) and T-134 P1 at the top of Next. A second mid-session message read only "featu" (cut off); nothing was logged for it.
  - New D-020: npm test's unhandled "onTaskUpdate" worker timeout (pre-existing, every test passes).
open_defects_blocking: []
optimizations_applied: []
