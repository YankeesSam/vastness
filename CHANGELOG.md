# Changelog

All notable changes to Vastness. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
versions follow [Semantic Versioning](https://semver.org/). Each release's notes on GitHub repeat its section here
and add the accuracy summary from `npm run ephem:check` (VN-EPH-008), attached as `ACCURACY.md`.

## [1.0.0] - 2026-12-02

The first release: the solar system and its spacecraft in the browser, positioned from NASA/JPL Horizons data.
Live at https://vastness.page/. Licensed under the Apache License 2.0; see LICENSE and NOTICE, and
THIRD_PARTY_NOTICES.txt for the packages the app bundles. Every data source and asset, with its terms and credit,
is listed in docs/DATA_SOURCES.md.

### Data and accuracy

- Compact Chebyshev ephemerides for the Sun, planets, Moon, dwarf planets and major moons over 1900-2100, fitted
  from Horizons and checked against held-out Horizons samples on every build (`npm run ephem:check`).
- Spacecraft trajectories over each mission's Horizons coverage, including ended missions; orbiters (Juno, LRO and
  others) stored relative to their parent body, with an illustrative orbit, labelled as such, outside the stored span.
- Time kept internally as TDB seconds since J2000, with UTC, TAI, TT and TDB conversions and the IERS leap seconds.
- Body orientation and spin from the IAU WGCCRE 2015 models; Voyager attitude from SPICE C-kernels.
- Earth satellites (ISS, Hubble, Tiangong, Starlink, geostationary) propagated with SGP4 from CelesTrak elements
  fetched at build time.
- Nothing is fetched from third parties at run time: all data ships with the app (strict Content Security Policy).

### Scene

- True positions and radii from metres to hundreds of AU with a floating origin and logarithmic depth.
- Orbits, spacecraft trails (past and predicted), markers, decluttered labels and picking at every scale.
- Emissive Sun with glow, surface textures, Saturn's rings, eclipse shadows, star background, spacecraft models.
- True and exaggerated scale with an animated switch, scale indicator, distance callouts and a light-speed pulse.
- Space weather (DONKI CMEs, storms and shocks; SWPC solar wind), DSN Now links, in-situ measurements for Voyager
  1 and 2 and Parker Solar Probe, and command light-time animation.

### Using it

- Orbit, pan, zoom and fly-to by mouse, touch and keyboard; follow; preset views; search and a grouped object list.
- Info panel with distances, light-time, speeds and mission details.
- Time bar with picker, play, pause, reverse, rate ladder, Now and a timeline of coverage and events.
- Share links that restore the view; Open Graph cards per preset.
- The "How vast is it?" overlay, a user guide and Help menu.
- Keyboard map, screen-reader announcements, high contrast, reduced motion and a no-WebGL fallback.
- Quality tiers, touch and bottom sheets on small screens; installable PWA that works offline.

### Not yet in 1.0

- The scheduled ephemeris refresh workflow (T-047) waits on a repository setting.
- The guided tour text (T-060) waits on review.
- The dimmable Milky Way image (T-065) and Firefox and WebKit in the e2e matrix (T-076).
