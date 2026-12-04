schema: 1
from_session: 52
to_session: 53
completed: [T-161, T-163, T-164, T-165]
failed: []
next_task_id: T-162
next_task: "T-162 the rest of VN-EXT-033: NOAA SWPC solar region summaries drawn as spots on the disc where no HMI image is near the date, and the daily sunspot number in the space weather panel (split from T-145)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/net/polite.ts
  - tools/helioviewer/select.ts
  - src/scene/sun/SunImage.tsx
  - src/core/spaceweather/sunimage.ts
  - src/app/info/SpaceWeatherPanel.tsx
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-033 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/exoplanets.json, data/models.json, data/landings.json, data/rotation.json (generated or long)
tests: "pass (vitest 933/933; typecheck, prettier clean; chromium e2e shapes, textures, budget, visual, accuracy, info, smoke, perf, pick, scale-modes 47/47)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Batch session (user asked for 3-6 related tasks): real shapes and maps for bodies drawn plain (W-040). T-161 survey, T-163 rotation, T-164 maps, T-165 67P shape.
  - T-163: Pluto, Ceres (NAIF Dawn PCK v06, as Horizons) and 67P rotation within 0.01 deg of new Horizons fixtures; rotation.test geodeticLat replaced by an exact (Eberly) solve, the old iteration diverged below the spheroid.
  - T-164: tools/maps (npm run maps) builds pluto/charon/ceres.jpg from USGS 8-bit mosaics (cached in .cache/maps, 418 MB); textures.json entries carry `built`, fetch.ts only verifies them. NASA 3D Resources Pluto.jpg is painted (no heart): not used.
  - T-165: 67P from the Rosetta SPC SHAP5 24k plate VRML (pds-smallbodies.astro.umd.edu); 18.7 km^3.
  - Tempel 1 split to T-166 (Horizons' model is the 2009 rate with an unmatched pole/W0); Triton and Uranian maps T-167; small moons and Vesta T-168. Candidates listed in docs/DATA_SOURCES.md.
  - T-162 unchanged: the NOAA warehouse answers on FTP only (https hung): tools/net needs an FTP path. SILSO is CC BY-NC; NOAA's DSD files carry the SESC sunspot number.
open_defects_blocking: []
optimizations_applied: []
