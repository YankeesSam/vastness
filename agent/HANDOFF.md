schema: 1
from_session: 95
to_session: 96
completed: [T-265]
failed: []
next_task_id: T-266
next_task: "OPAL maps (W-068): terms check, Hubble OPAL yearly global maps of Jupiter, Saturn, Uranus, Neptune as textures for the year shown (VN-EXT-037)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/textures/ (list only; open the entry and its test)
  - data/textures.json (head only, if present)
  - src/scene/bodies/materials.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only; VN-EXT-037 is the one)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather (list only), public/sun (list only), public/earth, public/stars.bin, public/stars, public/textures (list only), public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1380/1380; typecheck, prettier). e2e chromium rings + budget + visual + scale + perf + moons 26/26 (full suite not rerun)."
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-265: src/core/rings.ts FAINT_RINGS (Jupiter halo, main; Uranus 6,5,4,alpha,beta,eta,gamma,delta,epsilon; Neptune Galle, Le Verrier, Lassell, Adams), ringPlane(id,t,pole,node) from WGCCRE poles; FaintRings in src/scene/bodies/Rings.tsx, one annulus and one draw call per planet, gated by the bodies layer; canvas data-faint-rings="599,799,899".
  - Opacity is our log scale of the optical depth a pixel sees (tau x coverage via fwidth): faintAlpha 0.015..0.415, so broad dusty sheets (Jupiter halo, Galle, Lassell) stay fainter than narrow dense rings. No planet shadow on these rings (Saturn's only).
  - Adams arcs: Porco 1991 longitudes at 1989-08-18 carried at 820.1194 deg/day (Dumas 1999), measured from Neptune's equator node on the ICRF equator; after 1989 the layout is indicative only (Liberte and Courage drifted and faded), said in rings.ts and DATA_SOURCES.
  - Still needs-user: T-296 (ESA/ISRO image terms), T-194 (Yutu table), T-259 (story review). D-043, D-044 still open.
  - Local e2e: E2E_PORT=4190 (inkstem may hold 4173). Firefox storage-state navigation fails locally (D-039).
open_defects_blocking: []
optimizations_applied: []
