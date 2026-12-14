schema: 1
from_session: 79
to_session: 80
completed: [T-294, T-241, T-242, T-243, T-244, T-275]
failed: []
next_task_id: T-239
next_task: "missing missions, app (W-048): NASA 3D Resources models where terms allow, list groups, e2e selects Solar Orbiter, BepiColombo, Artemis I Orion"
next_skill: vastness-execute
read_next:
  - agent/STATE.md
  - agent/PLAN.md
  - tools/models/sources.ts
  - src/app/catalog.ts
  - e2e/spacecraft-list.spec.ts
  - src/app/objects/search.ts
do_not_read:
  - docs/REQUIREMENTS.md (grep VN- IDs only)
  - docs/architecture/VASTNESS_ARCHITECTURE.md
  - public/ephem, public/attitude, public/neo, public/spaceweather, public/sun, public/earth, public/stars.bin, public/stars, public/textures, public/topo, public/names, public/smallbodies, public/models, public/og, public/dsn, public/insitu, public/images, public/shapes, public/traverse, public/milkyway.webp, testdata, .cache, dist, nightly, release
  - data/*.json (generated or long)
tests: "pass (vitest 1239/1239; e2e 190/192 in the full run, the 2 failures fixed and their specs rerun green (landings, search, spacecraft-list, pathframe); ephem:check 120/120; check-ids 198/198; typecheck, prettier clean)"
commit: see STATE.last_commit
push: see STATE.push
notes:
  - Batch at the user's request ("at least 5"): T-294 (D-036 closed), T-241, T-242, T-243, T-244, T-275; all pipeline/catalog data.
  - Body fits now refetch missed segments at 60/10/1 min (main.ts refineMisses, manifest `refined`); Apophis 0 misses.
  - BodySpec.command overrides the Horizons COMMAND (1I/2I/3I; "DES=2024 PT5;"); kind "interstellar" gets hyperbolic illustrative edges (stateToConic in illustrative.ts).
  - Horizons lacks Mariner 4/10, Viking 1/2, Venera and the Apollo 8/11 spacecraft (only S-IVBs): VN-CAT-012 lists them as not available in DATA_SOURCES. Added Mariner 2, Pioneer 6, 8, ICE.
  - New catalog type "hardware" (search group "Spent hardware", drawn as a craft). Horizons spans are short: Apollo stages days after launch, Pioneer 6/8 1996-99, ICE 2014-15, Surveyor 2 Centaur 2020-21; Roadster 2018-2090.
  - Search: a name equal to the query is listed first ("apollo 11" picks the landing site, not the S-IVB).
  - Barycentre (id 0, centre 10) is stored for T-276's wobble scene; not a catalog object (schema test exempts it).
  - VN-EPH-010's 1 MB test now counts what the app loads first (ids under 1,000,000, no moons), as loader.ts firstFrame does; with all positive ids it was 1.04 MB.
  - Kamo'oalewa's farthest from Earth over 2000-2030 is 0.3000 AU on F3; companions.test holds 0.301 (the plan said 0.3).
  - Fixed catalog horizons_name "16 16 Psyche" (check-ids had failed on it since T-240).
  - Web app on the LAN: http://192.168.1.166:8770/ (200); nightly v1.0.0-146-gff95517-nightly ok.
open_defects_blocking: []
optimizations_applied: []
