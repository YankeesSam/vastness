# Ephemeris format

How Vastness stores positions: the binary file (VN-EPH-004), the manifest that describes the files (VN-DAT-005) and how the coefficients are fitted (VN-EPH-002, VN-EPH-003). Code: `src/core/ephem/format.ts` (reader and writer), `src/core/ephem/chebyshev.ts` (fit and evaluation), `src/core/ephem/elements.ts` (element segments), `src/core/ephem/ephemeris.ts` (runtime loading and composition). A change to the layout bumps the format version and updates this document in the same task.

Format version: 3

Version 2 adds element segments (VN-EPH-011). Version 3 adds non-singular element segments (T-097) in the version-2 layout. Position files keep the version-1 layout and version number, so every file written before version 2 is still valid and byte-identical; classic element files are version 2, non-singular element files version 3. Readers accept all three, and reject a kind that does not belong to the file's version.

## Conventions

- Time is TDB seconds since J2000 (JD 2451545.0 TDB), float64 (ADR-0003).
- Positions are km in the ecliptic and mean equinox of J2000 (Horizons `REF_PLANE=ECLIPTIC`, `REF_SYSTEM=ICRF`), geometric, relative to the file's centre; velocities are km/s and are not stored (position files: the derivative of the position polynomial; element files: the two-body velocity of the osculating elements).
- Every number is little-endian. Readers use `DataView`; no text is parsed.

## File layout

One file holds one object relative to one centre over a contiguous span of time, as a sequence of segments of one kind and one degree. Byte offsets:

| Offset | Size | Type | Field | Meaning |
|---|---|---|---|---|
| 0 | 4 | ASCII | `magic` | `"VNEP"` |
| 4 | 2 | u16 | `version` | 1 for position files, 2 for classic element files, 3 for non-singular element files |
| 6 | 2 | u16 | `header_bytes` | 64 in version 1, 80 in versions 2 and 3 |
| 8 | 4 | i32 | `object_id` | Horizons ID of the object (spacecraft are negative) |
| 12 | 4 | i32 | `center_id` | Horizons ID of the centre (10 the Sun, 399 Earth, ...) |
| 16 | 2 | u16 | `degree` | polynomial degree; each axis has degree + 1 coefficients |
| 18 | 2 | u16 | `components` | 3 for positions (x, y, z), 6 for elements |
| 20 | 4 | u32 | `segment_count` | number of segments |
| 24 | 8 | f64 | `coverage_start` | t0 of the first segment |
| 32 | 8 | f64 | `coverage_end` | t1 of the last segment |
| 40 | 4 | u32 | `segment_table_offset` | byte offset of the segment table (`header_bytes`) |
| 44 | 4 | u32 | `coefficients_offset` | byte offset of the coefficients (a multiple of 8) |
| 48 | 16 | | reserved | version 1: zero (the rest of the header) |
| 48 | 2 | u16 | `kind` | versions 2 and 3: 1 classic elements (version 2), 2 non-singular elements (version 3) |
| 50 | 6 | | reserved | versions 2 and 3: zero |
| 56 | 8 | f64 | `mu` | versions 2 and 3: GM of the centre, km^3/s^2 (0 for positions) |
| 64 | 8 | f64 | `mean_motion` | versions 2 and 3: reference mean motion n, rad/s |
| 72 | 8 | | reserved | versions 2 and 3: zero |

Segment table: `segment_count` entries of 16 bytes, each `t0` (f64) and `t1` (f64). Segments are contiguous (`t1` of one is `t0` of the next) and ascending; a time equal to `coverage_end` belongs to the last segment.

Coefficients: `segment_count` x `components` x (degree + 1) f64, segment-major, then component, then coefficient index 0..degree.

The file length is exactly `coefficients_offset + segment_count * components * (degree + 1) * 8`; a reader rejects any other length, an unknown version or kind, a header size or component count that does not match the version and kind, an element file without a positive `mu`, bad magic, or a segment table that is not contiguous or does not match the coverage.

## Evaluation

For a time t in segment [t0, t1]: tau = (2t - t0 - t1) / (t1 - t0); each axis is sum c_k T_k(tau) by the Clenshaw recurrence, and the velocity is the Clenshaw derivative times 2 / (t1 - t0). The evaluator writes into a caller-supplied array and allocates nothing (VN-EPH-005). Objects bound to a parent (the Moon, orbiters) are stored relative to it and composed at evaluation (VN-EPH-009).

## Element segments (VN-EPH-011)

For orbiters (lunar orbiters, Juno), whose position changes direction many times a day but whose orbit changes slowly. The six components are the osculating elements relative to the file's centre: semi-major axis a (km), eccentricity e, inclination i, longitude of the ascending node, argument of periapsis (rad, in the ecliptic J2000 frame), and L = M - n t (rad), where M is the mean anomaly, n is `mean_motion` and t is TDB seconds since J2000. Angles are unwrapped (continuous) within a segment. Elliptic orbits only.

Evaluation: each component by the Clenshaw recurrence at tau, M = L + n t, Kepler's equation M = E - e sin E by Newton iteration (at most 30 steps, from M + e sin M, or from pi when e >= 0.8), then the perifocal position and two-body velocity with `mu`, rotated by node, inclination and periapsis. For osculating elements the two-body velocity is the true velocity. On a synthetic polar orbit 100 km above the Moon with J2, and an e = 0.6 lunar orbit perturbed by Earth, element segments stay within the 2 km tolerance where position segments of the same size miss by hundreds of km (`src/core/ephem/elements.test.ts`). Where e is near zero the periapsis and M are individually ill defined; the pipeline fits both kinds and keeps the one that meets the tolerance (T-089).

### Non-singular elements (kind 2, version 3, T-097)

Components in order: a (km), k = e cos(w), i, node, h = e sin(w), and lambda - n t (rad), with w the argument of periapsis and lambda = w + M the mean argument of latitude; node and lambda are unwrapped within a segment. Evaluation: Clenshaw per component, then e = sqrt(k^2 + h^2), w = atan2(h, k), M = lambda + n t - w, and on as for classic elements. Near e = 0, w and M each swing through whole turns while k, h and lambda stay smooth, and the position depends only on w plus the true anomaly, so the ill-defined w cancels. On a synthetic polar orbit 50 km above the Moon with J2 at e = 1e-5 and 1e-4, non-singular segments of 2 h hold 2 km where classic ones miss by more than ten times that; they also hold the e = 0.6 case (`src/core/ephem/elements.test.ts`). The pipeline fits non-singular elements for every bound orbiter (`ELEMENT_KIND` in `tools/ephem/orbiters.ts`) against positions and keeps the smaller within tolerance.

### Mixed parts (T-097)

An orbiter's yearly part may also be stored as several files of both kinds: the element segments, with position files in place of the element segments that miss the tolerance (at a sample or at the Hermite midpoint between two) where positions do better there. A position file covers whole element segments, grown outwards to edges that are position segment boundaries too, so no segment is fitted again at an edge and the files stay contiguous (each starts where the one before ends). Where the position files still miss they are refined like a part of their own, even when positions over the whole part miss too often to be refined (LRO's 2011: 14 element misses, 93 position misses, none in the mix). The pipeline weighs this mix against each kind alone by the same rule (fewer misses, then fewer bytes) and lists it as `kept: "mixed"` in the manifest's `mission.parts`. The file layout does not change.

Position segments still over the tolerance after the 1 min refit are fitted once more from 5 s samples (`SUBMINUTE_STEP_S`; `step_minutes` 0.0833 in `refined`), kept where that is closer: Horizons can swing between two arcs within minutes (LRO on 2009-06-24 10:31 TDB, 28 km in a minute and continuous at 1 s), which 1 min samples cannot follow. With the mix this stores LRO's whole mission in 2.1 MB with no misses.

### Chunks about another centre (T-113)

A chunk entry may name its own `center`, when its file's states are relative to another body than the object's `center` (the file header's `center_id` says the same). Cassini's cruise before 2004 and Galileo's before 1995 are stored heliocentric (`center: 10`), fitted like any heliocentric spacecraft (spacecraft.ts, the 1 day to 1 min ladder), and their years at the planet relative to it; the object's `center` stays the planet, by which the app frames it. The runtime composes each chunk through its own centre, `relativeState` still answers relative to the object's centre, and `ephem:check` records and compares each reference epoch about the centre of the chunk it falls in (`center` on the F2 sample). It has to: Horizons' cassini_merge and galileo_merged were solved with older planetary ephemerides, and its answers about the Sun and about the planet, each composed with Horizons' own planet, differ by 431 to 708 km for Cassini (1997-2000) and 351 to 739 km for Galileo (1989-1994), measured 2026-11-30 with no file of ours between. The stored cruise follows the Sun-centred vectors; at the changeover the heliocentric position steps by that disagreement where it has not vanished (about 640 km for Galileo at 1995-01-01; Cassini's is under 50 km by 2004). The orbiter object lists the cruise under `cruise` (`center`, `until_tdb`, `bytes`, `max_error_km`, `query`).

### Moons (T-112)

The major moons in `data/moons.json` go through the orbiter fit (both kinds, the mix, misses refitted at 1 min) relative to their planet at a base step of about a 85th of their period, with `kind: "moon"` and `stored: "span"`: starting with the build year, a year at a time is added after then before it while the stored bytes stay within `budget_bytes` (1 MB per moon); each side stops at the first year that would overrun it or at Horizons' coverage. Moons at a step of an hour or more are fetched a decade per request.

## Manifest

`public/ephem/manifest.json`, written by `npm run ephem` (`tools/ephem/main.ts`) from `data/bodies.json`, with keys sorted at every level, two-space indent, LF, and no timestamps beyond the retrieval dates. Chunk files are `public/ephem/<id>/<first year>.bin`, one per object and chunk (`chunk_years`, a decade), so the app loads the current decade first (VN-EPH-010; a 2020s decade of the Sun, planets and Moon is about 0.5 MB).

Top level: `format_version` (the highest file version it lists: 1 while every file holds positions, 3 once an orbiter holds non-singular elements), `frame`, `credit` (JPL Horizons), `chunk_years`, `objects` (ascending ID). The frame origin (the Sun) is `{ id, name, origin: true }` with no files. Every other object:

| Key | Meaning |
|---|---|
| `id`, `name` | Horizons ID and name |
| `center` | Horizons ID of the centre the file is relative to |
| `query` | the Horizons query parameters used, sorted, without START_TIME and STOP_TIME (those are per chunk) |
| `retrieved` | latest UTC date (YYYY-MM-DD) among the chunks, from each cached response's own Date header |
| `source` | the `{source: ...}` of the response header's target line (e.g. DE441), distinct values joined by `; ` |
| `coverage` | `start`, `end` in TDB seconds since J2000 and `start_tdb`, `end_tdb` as dates |
| `chunks` | per file: `file`, `coverage`, `bytes`, `sha256`, `degree`, `segments`, `max_error_km`, `retrieved`, `start_time`, `stop_time`, `target` (the Horizons ID actually queried) |
| `tolerance_km` | the object's fit tolerance (VN-EPH-003) |
| `max_error_km` | `km`, `epoch` (TDB s) and `jd_tdb` of the largest error at held-out points |
| `misses` | segments that did not reach the tolerance at the step limit: `t0`, `t1`, `error_km` |
| `fallbacks` | chunks where Horizons had no ephemeris for the planet centre and the barycentre was used: `file`, `target` |
| `kind`, `designation` | small bodies only (T-107, T-084): `"comet"` or `"asteroid"` and the designation queried; `id` is the SPK ID, `query.COMMAND` is `'DES=<designation>;CAP;NOFRAG'` for a comet (the apparition closest to now, no fragments) or `'<number>;'` for a numbered asteroid or dwarf planet |

Heliocentric spacecraft (`kind: "spacecraft"`, from `data/catalog.json` entries whose parent is the Sun; `tools/ephem/spacecraft.ts`, T-038) carry the same keys plus:

| Key | Meaning |
|---|---|
| `kind` | `"spacecraft"` |
| `horizons_coverage` | `first`, `last`: Horizons' own first and last epochs (TDB s), read from its refusals one day outside them; `coverage` is that span rounded inwards to 10 minutes and clamped to 1900..2100 (VN-EPH-007) |
| `refined` | windows sampled again below 1 day: `t0`, `t1`, `step_minutes` (240, 30, 5, 1) |
| `seams` | position jumps in Horizons' merged trajectory (between its source files): `t` (the segment boundary, the last sample before the jump), `t_after`, `jump_km` |
| `query.STEP_SIZE` | the step ladder, `'1440 m' \| '240 m' \| ...` |

Spacecraft chunk files start at the coverage start (`<id>/<year of start>.bin`) and then follow the decades; their chunk entries have `requests` (Horizons requests for that chunk) instead of `retrieved`, `start_time` and `stop_time`. `max_error_km` for spacecraft is the largest error at every sample fetched (fitted and held out, at every step), not only the held-out ones.

Before fitting, the pipeline checks that the response's target, centre, frame (Ecliptic of J2000.0) and time scale (TDB) are what was asked for, and that the records run from the chunk start to its end at the requested step; anything else stops the run.

`public/ephem/index.json` (T-114) is written with it: per object the ID, name, centre, chunk files with their coverage, size and centre, and the illustrative edges, one object per line, without the provenance. The app reads only this (about 18 KB compressed against 149 KB for the manifest). `npm run ephem -- --only=<ids> --merge` runs some objects and puts them into the existing files, giving what a whole run would (VN-GEN-010).

`public/ephem/provenance.json` (T-277, VN-INF-023) is written with it too: the query parameters all objects share, then per object, one per line, the rest of its query, retrieval date, Horizons solution, tolerance and each file's coverage and fit error (`km`). The app loads it only when a read-out's source is opened (about 22 KB compressed). `public/ephem/refresh.json` holds the last `ephem:refresh` comparison per object: `retrieved` (the day Horizons was asked again), `max_km` and `epoch` (the largest position change against the version it replaced, and when), null when no time was comparable; an object no refresh has replaced is not in it.

## Fitting method

1. Sample the object from Horizons (geometric state vectors, TDB) over each chunk at `step_hours` (a divisor of 12 h, so every chunk has an even number of intervals). Even-indexed samples are fitted; odd-indexed ones, the midpoints, are held out.
2. For each segment, fit each axis by least squares (Householder QR) to the position samples, with the velocity samples as extra rows scaled to position units over the segment. Each degree 7..13 is fitted adaptively and the passing one with the fewest coefficients is kept (one degree per file); acceptance is by held-out error, not by the residuals at the fitted points (`tools/ephem/fit.ts`).
3. Check the fit at held-out points, the midpoints between samples. If the error exceeds the object's tolerance (10 km planets and Moon, 50 km spacecraft in cruise, 2 km low lunar orbiters), halve the segment and repeat, down to the sample step limit; a segment that still misses is listed in `misses`.
4. Spacecraft (VN-EPH-003, VN-EPH-007): each chunk is sampled at 1 day and fitted at every degree; a segment over half the tolerance at any sample (or held-out point) is sampled again at 4 h, 30 min, 5 min and 1 min and refitted at the chunk's degree. At 1 min, a step that disagrees with the trapezoid of its two velocities by more than 25 km is a seam: the 1 min gap around it is sampled at 60 equal intervals to place it within a second or so, a segment boundary goes there, and each side is fitted on its own points. What is still over 50 km at 1 min is listed in `misses`.
5. `npm run ephem:check` compares every file with reference samples not used in the fit (F2) and fails above tolerance (VN-EPH-008).
