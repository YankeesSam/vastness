schema: 1
from_session: 50
to_session: 51
completed: [T-153, T-157, T-158, T-154, T-155]
failed: []
next_task_id: T-160
next_task: "T-160 the Sun image on the Sun's sphere, not a camera-facing disc: project the SDO/SOHO image onto the hemisphere that faced the observer at the image time, carried by the Sun's rotation to the shown time; far side plain (fix D-031, VN-EXT-009 wording revised)"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/scene/sun/SunImage.tsx
  - src/core/rotation.ts
  - data/sun.json
  - tools/helioviewer/
  - e2e/sun.spec.ts
  - .claude/skills/vastness-scene/SKILL.md
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead; T-160 revises VN-EXT-009 only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/exoplanets.json, data/models.json, data/landings.json (generated or long)
tests: "pass (vitest 912/912; typecheck, prettier clean; full chromium e2e 131/131 after the Gannon baseline update; full npm run e2e for T-154 134 passed + 4 scale baselines updated)"
commit: d58c6cb
push: ok
notes:
  - Nightly green at d58c6cb (v1.0.0-72-gd58c6cb-nightly). Web app at http://192.168.1.166:8770/ (200). CI for d58c6cb was still running at handoff.
  - Batch session (user asked for 3-6 related tasks): T-153, T-157, T-158, T-154, T-155, one commit each.
  - CI on main was red at 8402383 (mobile tap flake): the loading note wrapped the phone top bar and moved the view centre mid-tap; fixed in T-153 (note out of flow under 768 px; mobile.spec waits for the shift the bars give).
  - Baselines updated with --update-snapshots: scale.spec 4 (T-154, only the scale-bar mask got narrower from box-sizing) and visual Gannon storm (T-155, inspector narrower at 1280 px: clamp(18rem, 18vw, 28rem)).
  - The search is a combobox (role combobox, listbox "Search results"); e2e specs use getByRole("combobox", { name: "Search objects" }). Groups other than Sun and planets start closed: specs open "Spacecraft N" before clicking a craft.
  - The time read-out is a button "Change time, ..." opening dialog "Time picker" with the "Date and time" input and the zone; specs open it first.
  - Phone: search behind the icon button "Search"; Tour and Share in ⋮; sheet handle "Sheet size", data-snap peek/half/full on #side-panel.
  - Inbox from chat: W-040 -> T-161 (survey real models for generic bodies), W-041 -> D-031, T-160 (Sun image faces the camera).
  - A pkill in this session also ended two stale wait loops left from earlier sessions (perf and nightly watchers); nothing real was stopped.
open_defects_blocking: []
optimizations_applied: []
