schema: 1
from_session: 54
to_session: 55
completed: [T-162]
failed: []
next_task_id: T-149
next_task: "T-149 the other rover traverses (VN-EXT-031): Opportunity and Spirit (PDS Geosciences / MER Analyst's Notebook), Zhurong and Yutu-2 (papers), Lunokhod 1 and 2 and the Apollo 15-17 LRV (LROC); terms first"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/traverse/parse.ts
  - tools/traverse/build.ts
  - tools/traverse/parse.test.ts
  - src/core/traverse.ts
  - src/scene/landings/Traverse.tsx
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-031 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/landings.json, data/rotation.json (generated or long)
tests: "pass (vitest 966/966; typecheck, prettier clean; chromium e2e 160/160)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - T-162: NOAA SWPC FTP warehouse via curl child process (tools/swpc/srs-build.ts, `npm run srs`; https mirror does not answer). SRS 1996..2026 + SESC sunspot number (DSD), one JSON per year in public/spaceweather/srs, years listed in data/srs.json (prettier-ignored). Finished years 2 requests each; current year = 335 daily files + quarterly DSD (`-- --refresh` re-gets folder, newest report, DSD).
  - SILSO not used: CC BY-NC 4.0 does not fit Apache-2.0 redistribution; NOAA's SESC number is public domain.
  - Visible view falls back to the SRS disc when no HMI image is within HMI_NEAR_DAYS = 2 (1 would have displaced the Gannon eruption image, 26 h before the storm). Before 2010-12 Helioviewer's HMI frames are all 2010-12-06, so 2010-07/10 quarterly dates now draw from SRS too.
  - SRS region numbers shown as printed (4 digits; NOAA's full number is +10000 after 2002-06). Spot arrangement within a region is illustrative (leader west, follower east, seeded small spots, at most 40 drawn); position, area, extent and count are the report's.
