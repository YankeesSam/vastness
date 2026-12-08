schema: 1
from_session: 59
to_session: 60
completed: [T-180, T-181, T-182, T-183, T-184]
failed: []
next_task_id: T-169
next_task: "T-169 Vesta: an asteroid object type (schema, layer, list group), Vesta in data/catalog.json and data/bodies.json, then Gaskell's Dawn shape and the USGS HAMO map; split it (catalogue and ephemeris vs shape and map) before starting"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/core/catalog/schema.ts
  - src/core/catalog/schema.test.ts
  - tools/shapes/build.ts
  - tools/maps/maps.ts
  - data/rotation.json (grep 2000004 only)
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-024 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/landings.json, data/neighbours.json, data/traverse/*.json (generated or long)
tests: "pass (vitest 1002/1002; typecheck, prettier clean; e2e 164/164 in one full run)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Batch s59 (user asked for 3-6 related tasks): T-146 split into T-180..T-184 (binaries as components); T-170 skipped, no tabled source for Lunokhod 1 or Yutu-2 (dead ends in PLAN).
  - ORB6 from http://www.astro.gsu.edu/wds/orb6/ (https refused); its ephemeris gives theta for the equinox of date (precession 0.00557 deg sin RA sec Dec a year) and Besselian epochs; T code "j" taken as a year like the catalogue does.
  - Companions take the primary's parallax; the primary is not moved for its reflex motion. Markers and labels (Neighbours.tsx rings) stay at catalogue places, the spheres follow the orbit.
  - Radii from papers checked in the PDFs (arXiv, pymupdf in a scratch venv); journal, volume and page from Crossref.
  - D-032 found and fixed: the scale switch could be skipped by one stalled frame (about 1.2 s right after the select, also on the base tree); stepAmount caps a frame at 0.25 s.
  - Left for later (PLAN note): Capella Aa/Ab, Epsilon Indi Ba/Bb.
  - Web app on the LAN: http://192.168.1.166:8770/ (200); nightly v1.0.0-97-g1329a3b-nightly ok.
open_defects_blocking: []
optimizations_applied: []
