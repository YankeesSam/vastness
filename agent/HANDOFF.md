schema: 1
from_session: 93
to_session: 94
completed: [T-263]
failed: []
next_task_id: T-264
next_task: "STEREO far side 2011-2014 (Helioviewer EUVI-A/B of the same moment) and the 2010 HMI images dated 2010-07-01/10-01 that are really 2010-12-06 (VN-EXT-035)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/helioviewer/build.ts
  - tools/helioviewer/select.ts
  - data/sun.json (grep the 2010 entries only)
  - docs/DATA_SOURCES.md (grep the Helioviewer row only)
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-EXT-035 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1364/1364; typecheck, prettier). e2e chromium spaceweather + charts 15/15 (full suite not rerun; only the flare line of the space weather panel changed)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-263: 1209 of 1336 DONKI flares now have a GOES class (114 X, 606 M, 449 C, 40 B) from NCEI's yearly XRS reports (2010..2017-06) and GOES-16/18 XRS flare summaries; rule and counts in donki.json flareNote. D-006 closed.
  - tools/ncei/hdf5.ts is a dependency-free HDF5 reader for those netCDF-4 files only; it throws on anything it does not read, so an NCEI format change stops `npm run donki` loudly (classes then fall back to none, note says so).
  - GOES-R summaries are science flux without the 0.7 factor: flares from mid-2017 to the GOES-16 switch read about 1.5x the class announced then (2017-09-06 X14.6 vs X9.3 announced); 2024 ones agree. Kept as NCEI gives it, said in the note and DATA_SOURCES.
  - Place matching uses the DONKI flare's CME source, which can differ from the flare's own; an event with the same start minute is taken regardless (14 cases at s93).
  - Still needs-user: T-296 (ESA/ISRO image terms), T-194 (Yutu table), T-259 (story review). D-043, D-044 still open.
  - Nightly v1.0.0-181-g212fb79 ok; web app on the LAN: http://192.168.1.166:8770/ (200).
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
