schema: 1
from_session: 27
to_session: 28
completed: [D-012, T-078, T-079, T-081]
failed: []
next_task_id: T-082
next_task: "T-082 user guide and Help menu"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - src/app/shell/Shell.tsx
  - tests/docs.test.ts
  - docs/DATA_SOURCES.md
  - src/app/tour/Tour.tsx
do_not_read:
  - docs/REQUIREMENTS.md (grep VN-* IDs instead)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/stars.bin, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, testdata, .cache, dist
tests: pass (vitest 651; e2e 89/89 with --workers=2; typecheck, prettier, check-deps, check-size 428 KB clean; ephem:check not run, no ephemeris change)
commit: 9c1b6f0
push: ok
notes:
  - D-012 was what turned CI red on 01d49a5 (perf GC test); now best of three attempts. Commit 3edb718.
  - T-078: CSP is the strictest set (img/style/worker 'self' only) and passes all e2e; model textures decode via createImageBitmap(Blob), which CSP does not gate. Policy lives in src/core/share/csp.ts.
  - T-079: sw.js built by the vastness-sw plugin with Vite's own esbuild (a hard Vite 7 dependency, not added to package.json). The SW does not run on the plain-http LAN address (not a secure context); localhost and Pages are fine.
  - T-079: data cache key is path?v=<16 hex of sha256> over every public/ file (about 2000), held in sw.js (97 KB raw).
  - T-081: preset cards live at p/<id>.html (crawlers see no fragments); regenerate images with `npm run build && node scripts/og-images.mjs`. Set VASTNESS_SITE_URL when T-080's domain lands.
  - Next: T-082 (P1) chosen over T-083 (P0 v1.0.0 release), which should come last in M8; T-080 needs-user (OI-2 domain and DNS). T-047 (needs-user) skipped.
  - nightly c9f6500-nightly ok; web app LAN http://192.168.1.166:8770/ (200), localhost 200. CI for c9f6500 still running at handoff (first run with the D-012 fix and the service worker); check it first.
open_defects_blocking: []
optimizations_applied: []
