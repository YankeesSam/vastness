schema: 1
project: vastness
milestone: M6
phase: 6
status: ready
active_task_id: T-297
active_task: "Fix D-051: the ephemeris refresh re-records its reference samples, then refresh the predicted spacecraft"
next_skill: vastness-execute
session: 105
updated: 2026-12-22T08:27:08-05:00
branch: main
last_commit: 58ea768
push: ok
git_owner: YankeesSam
git_repo: vastness
toolchain: "node 22 + npm 10 (floor node 22.12); Playwright Chromium (SwiftShader WebGL) for e2e, Firefox and WebKit matrix (T-076)"
fixture: "F1 testdata/horizons (T-015, lookups T-037); F2 testdata/reference (T-019, spacecraft T-038); F3 public/ephem (T-020, spacecraft T-038); F4 headless Chromium WebGL (T-005); F5 reference views (T-034)"
blockers: []
context_files_max: 8
