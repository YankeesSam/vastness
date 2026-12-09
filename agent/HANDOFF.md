schema: 1
from_session: 61
to_session: 62
completed: [T-189, T-190, T-191, T-192]
failed: []
next_task_id: T-170
next_task: "T-170 the remaining rover traverses (VN-EXT-031): Lunokhod 1 and Yutu-2; the sources are mostly closed or figure-only (PLAN lists what was tried)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/traverse/build.ts
  - tools/traverse/lunokhod.ts
  - data/traverse/lunokhod2.json (head only)
  - src/core/traverse.ts
  - tools/traverse/parse.test.ts
  - .claude/skills/vastness-ephemeris/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-EXT-031 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/sun.json, data/srs.json, data/exoplanets.json, data/models.json, data/neighbours.json, data/shapes.json (generated or long)
tests: "pass (vitest 1018/1018; typecheck, prettier clean; e2e 161/161 chromium + 7/7 firefox (E2E_PORT=4391: another project held 4173); ephem:check 75 objects pass; shapes --check 17 ok; check-size 535 kB of 1500)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Web app on the LAN: http://192.168.1.166:8770/ (200); nightly v1.0.0-103-g613ff37-nightly ok.
  - Batch s61 (user asked for 3-6 related tasks): T-150 split into T-189..T-192, all small-body touchdowns landed.
  - Sites on shaped bodies sit at the shipped mesh's radius under them (tools/shapes surfaceRadius -> data/shapes.json sitesKm, rebuilt by `npm run shapes`; adding a site on a shaped body needs a shapes rerun). Philae: 2.4751 km vs Heinisch 2017's 2.475 km confirms Cheops frame = pck00011 = SHAP5.
  - Bennu turns by bennu_v16.tpc because Horizons does (v17 differs by up to 10 deg in W). Ryugu has no Horizons rotation (n.a.); ryugu_v10.tpc checked by a kernel-value test instead.
  - bodies.json takes a per-body from_year (Bennu 1910); referenceEpochs follow it.
  - Shape sources may carry volumeTolerance (Itokawa: Abe 2006's +-4.9 percent; Gaskell's model is 3.4 percent under).
  - Hayabusa's point is only to the whole degree (Yano 2006); Hayabusa2's second touchdown (July 2019) has no site yet: coordinates not found.
  - e2e: ~/Development/inkstem serves vite preview on 4173 and Playwright reused it (every test saw the wrong app); run `E2E_PORT=4391 npm run e2e` while it is up.
  - Layer "Large asteroids" renamed "Visited asteroids" (still off); a body is drawn when a landing site on it is selected or followed.
open_defects_blocking: []
optimizations_applied: []
