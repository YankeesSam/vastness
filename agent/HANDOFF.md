schema: 1
from_session: 29
to_session: 30
completed: [T-082]
failed: []
next_task_id: T-080
next_task: "T-080 custom domain vastness.page on Pages with HTTPS and redirect"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - docs/TESTBED.md
  - scripts/check-pages.sh
  - .github/workflows/pages.yml
  - vite.config.ts
  - src/core/share/og.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, testdata, .cache, dist
tests: pass (vitest 690; e2e 93/93 with --workers=2; typecheck, prettier, check-deps, check-size 434 KB clean; ephem:check not run, no ephemeris change)
commit: 97bb7b7
push: ok
notes:
  - T-082: docs/USER_GUIDE.md is the one source; the app imports it with ?raw into a lazy chunk and renders a small Markdown subset as elements (no HTML). Keep the guide's headings and layer names in step with the app: tests/docs.test.ts fails when a side panel section or layer is missing from it.
  - Menu items now move focus back to the Menu button before acting, so dialogs opened from the menu (guide, shortcuts, About) return focus there.
  - CI was red at session start (f7b23b9) from D-005: the reduced-motion cut to Mars took 1550 ms against 1.5 s on the runner. Low severity; the user had said to revisit it later. Recorded on D-005 and left unchanged (no tolerance change without the user).
  - User bought vastness.page at Cloudflare (2026-12-02, WHOIS redacted, checked by RDAP), so T-080 is NOW, ahead of T-083 (v1.0.0 waits for the M8 exit criteria, which include the domain). Records must be DNS only (grey cloud).
  - nightly ac7fcdc-nightly ok; LAN http://192.168.1.166:8770/ (200).
open_defects_blocking: []
optimizations_applied: []
