schema: 1
from_session: 63
to_session: 64
completed: [T-135]
failed: []
next_task_id: T-133
next_task: "T-133 CDPP AMDA (VN-EXT-013): Juno FGM (juno-fgm-cruise60, juno-fgm-orb60) and Rosetta MAG (ros-magib-*) via AMDA HAPI 2.0; read AMDA's terms and credit lines first; measure cache size per year, then pick chunk_days and bin_hours"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/hapi/build.ts
  - tools/hapi/parse.ts
  - tools/hapi/parse.test.ts
  - data/insitu.json (servers and the galileo entry as the pattern)
  - e2e/insitu.spec.ts
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-013 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/neighbours.json, data/shapes.json (generated or long)
tests: "pass (vitest 1026/1026; typecheck, prettier clean; e2e 170/170 chromium + firefox (E2E_PORT=4391))"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Web app on the LAN: http://192.168.1.166:8770/ (200); nightly v1.0.0-109-g70d55a9-nightly ok.
  - T-135: the build now bins each HAPI response as it reads it back from the cache (PoliteClient.cachedBody), so many-chunk datasets do not hold every row in memory; a rebuild of all in-situ files from the cache is byte-identical.
  - PDS PPI on 2026-12-09 was flaky (intermittent nginx 404s, dropped connections, each cleared on retry); the polite client stops on the first error, so long runs went through a shell loop that restarts `npm run hapi -- --only <file>` (cache resumes). Expect the same of AMDA (503s seen 2026-12-03).
  - New per-dataset `skip` spans in data/insitu.json: Galileo 1999-11-25 00:00-04:08:21 answers HTTP 500 to any request touching it (4-hour gap).
  - tools/ run under node --experimental-strip-types: no TypeScript parameter properties or enums there (caught at run time, not by tsc).
  - T-047 still needs-user (Actions may create pull requests); skipped.
  - e2e: run `E2E_PORT=4391 npm run e2e` if ~/Development/inkstem holds 4173.
open_defects_blocking: []
optimizations_applied: []
