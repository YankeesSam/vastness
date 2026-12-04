schema: 1
from_session: 49
to_session: 50
completed: [T-156, T-159, T-151, T-152]
failed: []
next_task_id: T-153
next_task: "T-153 navigator: grouped disclosures with counts (Sun and planets open, rest closed, remembered in prefs), moons under their planet, landing sites under their body, exoplanet hosts by distance; search as a combobox with listbox; skip links"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/objects/ObjectList.tsx
  - src/app/objects/search.ts
  - src/app/objects/ObjectList.module.css
  - src/app/ui/Disclosure.tsx
  - src/app/shell/Shell.tsx
  - e2e/keyboard.spec.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, testdata, .cache, dist, nightly, release
  - data/exoplanets.json, data/models.json, data/landings.json (generated or long)
tests: "pass (vitest 902/902; typecheck, prettier clean; full e2e 127/130 then the 3 rerun green: budget and spaceweather specs fixed for the popover, exoplanets timed out under load only)"
commit: 512cf7c
push: ok
notes:
  - Nightly green at 512cf7c (v1.0.0-65-g512cf7c-nightly). Web app at http://192.168.1.166:8770/ (200).
  - Batch session (user asked for 3-6 related tasks): T-156, T-159, T-151, T-152 of the redesign order, one commit each; T-153 left for its own session (big).
  - Baselines updated twice with --update-snapshots: T-159 (masked chrome edges moved with the side panel padding and panel surface) and T-151 (the scene is now centred between the panels, D-025). Scene pixels otherwise unchanged.
  - e2e starts as a returning visitor: playwright.config storageState sets vastness.prefs {welcomed:true}; a11y.spec "welcome card" clears it. Specs that write vastness.prefs themselves include welcomed:true.
  - New shared pieces in src/app/ui (Panel, Section, Disclosure, Popover, Tabs, Readouts) and src/app/shell/MenuButton.tsx; T-153 should build the groups on Disclosure and the T-154 sheet on Popover's narrow-screen CSS.
  - Canvas data-view-shift="x,y" is the image shift for the free area (D-025); specs that click the followed object add it to the canvas centre (mobile, landings, info).
  - Requirements rev P (new VN-UI-006 welcome card) and rev Q (VN-UI-001 inspector wording).
  - exoplanets.spec VN-EXT-014 timed out once in the full run (data-exohosts empty after 10 s) and passed alone; watch for a repeat under load (like D-008).
  - The light pulse read-out now lives in the Layers popover, so it is only visible while that is open; revisit in T-155 if it should show over the view.
open_defects_blocking: []
optimizations_applied: []
