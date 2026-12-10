# WORKINGLIST

Human inbox. One bullet per item under Inbox. The agent's inbox skill turns these into T-* or D-*.

Format (any of):

    - [ ] kind:defect short text
    - [ ] kind:feature short text
    - [ ] kind:note short text

Answers to open items: `- [x] W-002 → OI-1 Apache-2.0, VN-GEN-007, T-010 kind:note OI-1: MIT` (docs/REQUIREMENTS.md section 7 lists OI-1..OI-10).

## Inbox

- [x] W-001 → OI-1 (question copied as context for W-002) **OI-1** Licence: MIT (the user's other projects) or Apache-2.0 (as the design document allows)? Default MIT.
- [x] W-002 → OI-1 Apache-2.0, VN-GEN-007, T-010 kind:note OI-1:  You pick, whichever one is open source but also doesn't allow someone to just take the work uncredited or do a minor 1 line change and call it their original work.
- [x] W-003 → OI-3 answered, T-007 kind:note OI-3: Git hub pages works.
- [x] W-004 → VN-CAT-002 (+JWST), VN-CAT-007, VN-DAT-009, T-091..T-094 kind:note OI-4: More, at least the VN-CAT-002.  lets also pick a few operational Starlink sats, some geosats, and others
- [x] W-005 → OI-5 default 1900-2100 kept (see HANDOFF notes) kind:note OI-5: Unsure what this question is asking

- [x] W-006 → OI-7, VN-DAT-006, T-047 kind:note OI-7:  That is enough for now.  We will want to eventually have also a manual refresh in the future.
- [x] W-007 → OI-8, ADR-0006, T-062 kind:note OI-8:  All are acceptable, provide attribution where needed.
- [x] W-008 → OI-9, TESTBED, VN-PRF-001, T-075 kind:note OI-9:  This is a 7300x3d, 4070 Super, Chrome, UW panel (typical resolution)
- [x] W-009 → OI-10 confirmed kind:note OI-10:  Yes looks good
- [x] W-010 → TESTBED VN-PRF-001 result kind:note ?stats on the reference machine: 100 fps (frame 10.0 ms, p95 10.2 ms), buffer 3440x1277, quality high, 28 draws, 28,290 triangles
- [x] W-011 → VN-SCN-009, T-098; T-062 pulled to Next kind:feature populate the planet textures with actual topology maps, with proper orientation and spin
- [x] W-012 → T-096 pulled to Next kind:feature the spacecraft with 3D models where possible
- [x] W-013 → VN-SCN-010, T-099 (absorbs D-003) kind:feature planets should cast a shadow, for example Saturn on its rings, Earth on the Moon
- [x] W-014 → VN-EXT-001 widened, VN-EXT-005..007; T-086 to Next, T-100, T-101, T-102 kind:feature space weather depicted as a storm, with mass and energy (CDAW), and NOAA measured near-Earth solar wind; after rotation, textures and shadows (session 18 chat)
- [x] W-015 → VN-EXT-008..011, T-103..T-106 in Next kind:feature yes to USGS place names, Helioviewer real Sun, Minor Planet Center asteroid belt (kept optimized), SPICE spacecraft attitude (session 18 chat)
- [x] W-016 → VN-EXT-012..015, T-107..T-110 in M9 kind:feature confirmed later milestone additions: Deep Space Network Now, NASA CDAWeb / HAPI, Exoplanet Archive, comets
- [x] W-017 → PLAN Later "Revisit" (P2 notes) kind:note revisit later: NASA GIBS, NASA EPIC, SWPC aurora oval, JPL Sentry, Scout and Fireball, Gaia, NASA Image and Video Library, Launch Library 2
- [x] W-024 → VN-EXT-022, T-125 kind:feature better look for CMEs, flares and solar wind: right now they are just cones (session 31 chat)
- [x] W-025 → D-015, T-124 kind:defect comets show as null images (session 31 chat)
- [x] W-026 → VN-EXT-023, T-126 kind:feature large moons in higher resolution with proper topography (session 31 chat)
- [x] W-027 → VN-EXT-024, T-127 kind:feature non-spherical moons (e.g. Phobos) drawn with their real shape, not spheres (session 31 chat)
- [x] W-018 → VN-EXT-016, T-118 in M9 kind:feature confirmed from W-017 revisit list (session 32 chat): NASA GIBS (Worldview) daily Earth imagery, real clouds for the date shown
- [x] W-019 → VN-EXT-017, T-119 in M9 kind:feature confirmed from W-017 revisit list (session 32 chat): NASA EPIC (DSCOVR) full-disc Earth images for the info panel
- [x] W-020 → VN-EXT-018, T-120 in M9 kind:feature confirmed from W-017 revisit list (session 32 chat): NOAA SWPC OVATION aurora oval over the poles during storms (with T-102)
- [x] W-021 → VN-EXT-019, T-121 in M9 kind:feature confirmed from W-017 revisit list (session 32 chat): JPL Sentry (impact risk), Scout (unconfirmed new NEOs), Fireball (atmospheric impacts plotted on Earth)
- [x] W-022 → VN-EXT-020, T-122 in M9 kind:feature confirmed from W-017 revisit list (session 32 chat): Gaia (ESA archive) stars with distances for a 3D neighbourhood beyond the bright stars, as a cut-down set
- [x] W-023 → VN-EXT-021, T-123 in M9 kind:feature confirmed from W-017 revisit list (session 32 chat): NASA Image and Video Library mission images in the info panel
- [x] W-028 → D-018, T-128 kind:defect any of the menu options (About Vastness etc) is not closeable after it opens; have to refresh the page (session 32 chat)
- [x] W-029 → VN-EXT-025, T-129 kind:feature zooming out, show the heliosphere (termination shock, heliopause, bow-shock region) and the Oort cloud as shells at their estimated sizes, so their scale reads against the planets and the Voyagers (session 38 chat)
- [x] W-030 → VN-EXT-026, T-130 kind:feature neighbouring stars named and labelled in the Gaia neighbourhood (Proxima and Alpha Centauri, Barnard's Star, Sirius, ...), with their distances (session 38 chat)
- [x] W-031 → VN-EXT-027, T-131, T-132 kind:feature the closest known black hole (Gaia BH1, about 480 pc / 1,560 ly) marked when zoomed far out; it lies past the current 65 pc camera limit, so the limit or scale would need to widen (session 38 chat)
- [x] W-032 → VN-EXT-028, T-134 kind:feature some representation of the Oort cloud, not just a sphere (session 40 chat)
- [x] W-033 → VN-EXT-029, VN-EXT-030, VN-EXT-031, T-138, T-139, T-140 kind:feature New features to add: locations of landing probes and rovers, and other landing missions including for operational probes/rovers.  When selected, show photos from the mission. For rovers, if possible, show track over time (session 41 chat)
- [x] W-034 → D-023, T-141 kind:defect Also defect to more, earth satellites are all empty models (session 41 chat)
- [x] W-035 → VN-CAT-008, T-142 kind:feature Ideally have real 3d models, if available and able to use (session 41 chat, for the Earth satellites)
- [x] W-036 → VN-SCL-006, T-143 kind:feature Let's add also to the tour of how vast is it? A walkthrough of the closest star (session 41 chat)
- [x] W-037 → VN-EXT-032, T-144 kind:feature neighbor stars should ideally be selectable and also have their own models (session 41 chat)
- [x] W-038 → VN-EXT-033, T-145 kind:feature I think we also had a task to add sunspots data to sun to more accurately represent its look? (session 41 chat; there was none: the Sun shows SDO/AIA 171 EUV images, T-104)
- [x] W-039 → T-148 kind:feature For next session lets plan a deep UX walkthrough of both desktop and mobile. An expert, objective UX design perspective that identifies how to design the front end more cohesively and also identifies bugs. Keep what has been added, but the side panel keeps growing as features are added; look for opportunities to show and let a user configure layers, and navigate to objects more easily. (session 46 chat)
- [x] W-040 → T-161 kind:feature inspect remaining generic models (dwarf planets, moons, comets etc) and see if we can fill those with a real models (session 50 chat)
- [x] W-041 → D-031, T-160 kind:defect the sun with space weather the image used it locked, rotating around the sun doesn't change this (session 50 chat)
- [x] W-042 → D-033, VN-EXT-009 rev S, T-203, T-204 kind:defect fix the sun only showing its surface and dark spots on one side of the sphere, the other wise is blank/ultraviolet (session 69 chat)
- [x] W-043 → VN-EXT-022 rev S, T-205, T-206 kind:feature make the solar flares, CME and others unique looking and more graphically neat, e.g. right now they look like fireworks (session 69 chat)
