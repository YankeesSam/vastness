schema: 1
from_session: 62
to_session: 63
completed: [T-170]
failed: []
next_task_id: T-135
next_task: "T-135 Galileo at Jupiter magnetometer (VN-EXT-013): PDS PPI magspheric survey as `more` on galileo; measure a dense month, pick chunk_days, run cached in the background; Jupiter events back, e2e to 1996-06-27"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/hapi/build.ts
  - tools/hapi/parse.ts
  - tools/hapi/parse.test.ts
  - data/insitu.json (galileo entry only)
  - e2e/insitu.spec.ts
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-013 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/neighbours.json, data/shapes.json (generated or long)
tests: "pass (vitest 1025/1025; typecheck, prettier clean; e2e 170/170 chromium + firefox (E2E_PORT=4391); check-size 536 kB of 1500)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Web app on the LAN: http://192.168.1.166:8770/ (200); nightly v1.0.0-106-g32ca495-nightly ok.
  - T-170 source: LROC featured-site maps serve GeoJSON at https://www.lroc.asu.edu/geojson/<layer>.geojson (layer names in the page's data-overlayData). Lunokhod 1 (path + 9 undated stops), Lunokhod 2 (dated stops = Karachevtseva Table 6), Chang'e 4 (path in 22 pieces + 52 rover sightings dated by NAC image). Chang'e 3 has no traverse layer.
  - Lunokhod 1 stops 1-9 taken as the nights after lunar days 1-9 (inferred: path distance 0.84-1.0 of astronaut.ru's odometer running total; stops 8-9 could also be days 9-10, noted in DATA_SOURCES).
  - Landing markers moved to LROC's landers: Luna 17 (38.23764 N, 35.00179 W; was NSSDCA 38.28, -35.0) and Chang'e 4 (45.4561 S, 177.5885 E; Liu 2019's 177.5991 E on Chang'e-2 maps is 1.3 km away). Yutu-2 status note: seen moved 14 Jan 2026.
  - New T-193: Yutu (Chang'e 3) and Sojourner traverses, the last rovers VN-EXT-031 names.
  - e2e: run `E2E_PORT=4391 npm run e2e` if ~/Development/inkstem holds 4173; never two e2e runs at once on one port (the second fails wholesale when the first one's server stops).
open_defects_blocking: []
optimizations_applied: []
