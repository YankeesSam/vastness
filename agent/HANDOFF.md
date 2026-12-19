schema: 1
from_session: 94
to_session: 95
completed: [T-264]
failed: []
next_task_id: T-265
next_task: "faint rings (W-067): Jupiter, Uranus, Neptune rings at PDS radii (VN-SCN-019)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/core/rings.ts
  - src/scene/bodies/ (list only; open the ring component)
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-SCN-019 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1374/1374; typecheck, prettier; sun --check 0 problems). e2e chromium spaceweather + about 13/13 (full suite not rerun; only the Sun image and the about credit changed)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-264: EUV images of 2011-01-01..2014-09-27 have `stereo` (STEREO-A, STEREO-B EUVI 171 within 2 h, observerLon/Lat from getJP2Header HGLN_OBS/HGLT_OBS) in place of `back`; 13 of 15 (Helioviewer has no STEREO frames in the first days of 2013 and 2014; those keep the companion). Canvas data-sun-far is stereo or companion.
  - Helioviewer draws EUVI in a blue table; the shader recolours it to a fitted AIA 171 table at the SDO disc's mean brightness (sRGB maths; files unchanged). Early 2011 (A and B 184 deg apart) and 2014 (both about 165 deg from Earth) leave oblique bands where the plain Sun shows through.
  - Images whose nearest frame is more than 2 days from their date are left out of that view: HMI 2010-07-01, 2010-10-01, 2011-01-01 (the region summary is drawn there). visible now has 77 entries against 80 EUV.
  - STEREO terms: STEREO Copyright Notice (rev. 2008), public education and non-commercial use needs no authorization; credit "Courtesy of STEREO/SECCHI consortium" in sun.json, About and DATA_SOURCES.
  - Still needs-user: T-296 (ESA/ISRO image terms), T-194 (Yutu table), T-259 (story review). D-043, D-044 still open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
