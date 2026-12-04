schema: 1
from_session: 51
to_session: 52
completed: [T-160, T-145, T-125]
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
  - data/sun.json, data/exoplanets.json, data/models.json, data/landings.json (generated or long)
tests: "pass (vitest 923/923; typecheck, prettier clean; chromium e2e spaceweather, visual, budget 24/24)"
commit: 0f9af8c
push: ok
notes:
  - Batch session (user asked for 3-6 related tasks, the Sun and space weather): T-160, T-145, T-125, one commit each.
  - T-160 (D-031): the Sun image is a sphere at 1.002 r whose shader maps each point into the image taken from Earth's direction at the image time, carried by the IAU Sun rotation; far side plain; the corona beyond the limb is no longer drawn. Canvas data-sun-face. VN-EXT-009 reworded (revision R).
  - T-145: SDO/HMI continuum (Helioviewer source 18) for the same 80 dates, hmi-*.png; both views 8.7 MB; MAX_TOTAL_BYTES raised 9 -> 24 MB at the user's word (it was an arbitrary guard, not a requirement). Panel radio "Extreme ultraviolet / Visible light" (store sunView, not in the URL).
  - T-125: CME clouds are one point draw and the wind another; Gannon storm 20 draws at high tier. The Gannon visual baseline still passed, no snapshot update.
  - T-162: the NOAA warehouse answers on FTP only (https hung): tools/net needs an FTP path. SILSO is CC BY-NC; NOAA's DSD files carry the SESC sunspot number.
open_defects_blocking: []
optimizations_applied: []
