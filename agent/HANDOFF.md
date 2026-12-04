schema: 1
from_session: 47
to_session: 48
completed: [T-138, T-139, T-140]
failed: []
next_task_id: T-148
next_task: "T-148 expert UX walkthrough, desktop and mobile (user W-039): docs/ux/REVIEW.md, D-* for bugs, follow-up slices in Next"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/scale/ScaleControls.tsx
  - src/app/objects/ObjectList.tsx
  - src/app/shell/Shell.tsx
  - src/app/info/InfoPanel.tsx
  - e2e/mobile.spec.ts
  - docs/TESTBED.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/exoplanets.json, data/models.json, data/landings.json (generated or long)
tests: "pass (vitest 877/877; e2e 131/131 full run, first render 1.5 s on fast 4G; typecheck, prettier clean; nasaimages --check 61 ok)"
commit: b2bb07f
push: ok
notes:
  - Nightly green at e835808 (v1.0.0-55-ge835808-nightly). Web app at http://192.168.1.166:8770/ (200).
  - User asked for a batch of 3-6 related tasks: did the landing-site set T-138, T-139, T-140. T-140 covers Curiosity and Perseverance only (MMGIS); other rovers split to T-149, small-body touchdowns to T-150 (no rotation models for 67P, Eros, Itokawa, Ryugu, Bennu).
  - User (W-039) asked to plan a deep UX walkthrough of desktop and mobile next: T-148 is NOW, P0. It is a review task: findings, defects and follow-up slices; keep every feature. The layer checkboxes live in src/app/scale/ScaleControls.tsx, the side panel in src/app/shell/Shell.tsx.
  - Landing coordinates: checked against fetched source text for Apollo, Luna, Surveyor, Viking, Pathfinder, Spirit, Opportunity, Phoenix (nominal), Blue Ghost, LROC sites (Chang'e 3 zone, 5, 6, Chandrayaan-3, SLIM, IM-1), Chang'e 4, Tianwen-1, InSight. From the cited paper but not seen in fetched text (paywall): Curiosity, Huygens, Beagle 2; Perseverance from NASA's announcement (its cited NSSDCA page lacks numbers); Venera/Vega from the literature (about 150 km).
  - Fly-to a landing site swings the view to look straight down (Controls.tsx, directionAngles/blendAngle); sites on the far side of their body are hidden (facesCamera). Mars in the e2e is on its night side at 00:00 UTC 2026-06-01; that is real lighting.
  - e2e a11y and camera specs now click the Mars button with exact: true ("Mars Pathfinder and Sojourner" also matched).
  - Raw rover images change with each `npm run nasaimages` refresh (cached in .cache/nasaimages; a rebuild on the same cache is identical).
