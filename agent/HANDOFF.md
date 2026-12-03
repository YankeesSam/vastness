schema: 1
from_session: 34
to_session: 35
completed: [T-118]
failed: []
next_task_id: T-119
next_task: "T-119 NASA EPIC full-disc Earth sparse series in Earth's info panel (VN-EXT-017)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - docs/DATA_SOURCES.md
  - tools/gibs/parse.ts
  - tools/gibs/build.ts
  - src/scene/bodies/daily.ts
  - src/app/info/InfoPanel.tsx
  - tools/net/polite.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist, nightly, release
tests: "pass (vitest 705; e2e 107/107 with --workers=1; under 4 workers one [timed] camera spec failed per run, a different one each time: load flakiness; typecheck, prettier clean; gibs --check 49 images 0 problems)"
commit: pending
push: pending
notes:
  - T-118 pattern for T-119: tools/gibs mirrors tools/helioviewer (select dates from donki.json storms + regular series, PoliteClient binary get cached in .cache/<src>, manifest in data/<src>.json with SHA-256, --check, budgets).
  - GIBS gives JPEG, not webp (plan said webp); no webp encoder in deps, JPEG kept as served (~570 KB each, 28.0 MB total, cap 32 MB).
  - No-data (black) pixels in a day image are filled from the base map by withDailyBlend in Earth's material; Earth holds the base map and one day image (two 2k maps) while drawn large.
  - Daily imagery has no layer switch of its own: it follows "Surface textures". canvas data-earth-day names the day shown.
  - D-019: the 2025-11-12 SNPP day is half empty (outage); NOAA-20 fallback logged, not done.
  - Terra stopped observing 2026-12-01 (Earthdata banner); MODIS is only used before 2015-11-24 here.
  - WebKit still skipped locally (user, once: `sudo npx playwright install-deps webkit`).
open_defects_blocking: []
optimizations_applied: []
