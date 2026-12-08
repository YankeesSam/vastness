schema: 1
from_session: 57
to_session: 58
completed: [T-174, T-175, T-176]
failed: []
next_task_id: T-170
next_task: "T-170 the remaining rover traverses (VN-EXT-031): Lunokhod 1 and 2, Yutu-2; no machine-readable or tabled source found yet for any (leads in PLAN)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/traverse/parse.ts
  - tools/traverse/apollo.ts
  - tools/traverse/build.ts
  - src/core/traverse.ts
  - tools/traverse/parse.test.ts
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-031 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/landings.json, data/rotation.json, data/traverse/*.json (generated or long)
tests: "pass (vitest 983/983; typecheck, prettier clean; e2e 162/162 in one full run)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Batch s57 (user asked for 3-6 related tasks): T-170 split into T-174 (Apollo 15), T-175 (Apollo 16), T-176 (reduction checked on Apollo 17); T-170 keeps Lunokhod 1/2 and Yutu-2.
  - Source: Smith and Mastin 1973 NASA TN D-7469 (NTRS PDF, typed tables, read from page images at 110 dpi with a scratch venv pymupdf). Bearing and range are TO the origin (LM, or ALSEP/SEP where the system was initialized); TN times are day hh mm ss GET and, like the Mission Reports, leave out the MCC clock updates.
  - Rows without a readout are kept in data/traverse/apollo1x.json (faithful transcription) and dropped by navTraverse; `at` places a row at a named place (LM arrivals without readout; Apollo 16 RIP at LROC's LRV).
  - Unreachable in s57: ScienceDirect (Wagner et al. 2017 station table; Cloudflare check, not bypassed), Chrome extension not connected. Yutu-2: Liu et al. 2020 Sci China Inf Sci 63 140901 gives the first five lunar days only as a figure (33 waypoints, lander 177.588 E 45.457 S).
