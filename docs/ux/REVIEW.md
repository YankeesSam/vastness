# UX review: desktop and mobile (T-148)

Session 48, 2026-12-04, build at 5813dae. The review covers the whole front end without changing it. Every existing feature stays; the proposal changes only where things live and how they are reached.

Method: the production build (`vite preview`) in Playwright Chromium with SwiftShader (F4). A script drove each flow and measured the DOM. Viewports: 1280×800 desktop, 3440×1440 ultrawide, 800×1024 tablet, 390×844 phone and 844×390 phone landscape. Dark, light and high-contrast themes, each with and without large text. Keyboard only from page load. axe-core (WCAG 2.2 AA) ran on light with many layers on, on high contrast with large text, and on the phone in light with large text, and found no violations. No screenshots are committed. The numbers below come from the script.

Requirements in scope: VN-UI-001 (shell), VN-UI-003 (settings and layers), VN-ACC-001 (keyboard), VN-ACC-002 (screen readers), VN-ACC-003 (contrast, large text).

## What works

- The 3D view is the hero. The first load at 1280×800 shows a textured Earth with live satellites, and the scale bar gives distance a concrete meaning.
- The info panel is excellent once you reach it: plain-language read-outs, the light-time explanation, mission photos, landing facts with sources, and the command-and-reply control.
- The tour ("How vast is it?") is the best onboarding the app has. Its card is clear and placed well on desktop and phone.
- Accessibility basics are in place. Every control has a name, there is a visible focus ring on each of the first 60 stops, the dialogs close by Escape, Close and backdrop, the polite live region says "Arrived at Mars, following it.", and axe reports nothing at AA.
- High contrast with large text is legible and coherent.
- The shortcut set is small and sensible (`/`, Space, N, F, Esc, ?), and the help dialog lists all of it.

## Findings, ranked by impact

### 1. Choosing an object shows nothing about it (critical, desktop and phone)

The side panel stacks every section in a fixed order: Views, Objects, Layers, Sky, Quality, Light pulse, Trails, the data panels, then Info. The object list alone is 7,924 px tall: 315 entries in 9 groups, of which Exoplanet hosts is 160 entries and 3,934 px. Info starts 8,956 px down the panel, about 13 screens at 1280×800. With Space weather, DSN and Impact hazard on, Info moves to 12,295 px, and with high contrast and large text to 15,161 px.

So a click on "Voyager 1" highlights the button and flies the camera, but the read-outs, photo and command control stay out of sight. On the phone the sheet stays open over the target and Info is just as far down. The app's best content is effectively hidden. VN-UI-001 places "object list, info panel" together in one side panel, and that no longer scales.

### 2. The selected object is centred behind the panel (high, desktop and phone)

The camera centres its target in the full window, not in the part the panels leave free. At 1280×800 with the 18rem panel open, the target is at x=640 while the free area's centre is x=779. The distance call-outs to its left ("Sun: 796 million km · 44.3 light-minutes") run under the panel and are cut off (Earth, Europa, the Moon). On the phone with the sheet open, the chosen Titan sits behind the sheet. D-025.

### 3. The side panel mixes four jobs (high)

The one scrolling column holds four different jobs:

- navigation (Views, Objects);
- what is drawn (19 layer checkboxes);
- view settings (Sky sliders, Quality, Trail range, Light pulse);
- live data that appears only when a layer is on (Space weather 1,651 px, DSN 1,121 px, Impact hazard 536 px).

Turning on "Space weather" changes nothing you can see in the panel, because the new section appears below Trails, about 9,000 px down.

The layer list itself mixes kinds:

- render switches: Bodies, Markers, Labels, Orbits, Trails, Distances;
- object families: Comets, Dwarf planets, Major moons, Asteroids and Kuiper belt, Exoplanet hosts;
- surface overlays: Surface textures, Topography, Surface names;
- data overlays: Space weather, DSN, Impact hazard, Heliosphere.

Some details make it harder to scan. A wrapped checkbox label runs back under its box (no hanging indent). "Sun glow size" puts its slider beside the label, while the other two sliders sit below theirs. The sliders show no value.

### 4. Keyboard path to the time bar and to Info is 351 Tab stops (high, VN-ACC-001)

From page load, Tab visits 6 top-bar controls, 5 views and every one of the 315 object buttons before reaching Layers, Info and the time bar (Info at stop 351, time bar at 352). The landmarks exist (header, aside "Side panel", footer "Time"), so screen-reader users can jump by landmark. Keyboard-only sighted users cannot. There is no skip link and no shortcut to the info panel or the time bar. The canvas is not focusable (tabIndex −1), so the arrow-key orbit works only once focus is nowhere in particular.

### 5. The phone layout spends a third of the screen on chrome and clips controls (high, VN-PRF-005, VN-ACC-003)

- At 390×844 the top bar takes three rows (100 px) and the time bar four (105 px), together 24% of the height. With large text they take 123 + 165 px, 34%.
- In the playback row, "Now" sits at x 350–396 on a 390 px screen, so it is clipped. With large text it sits at x 432–490, entirely off-screen with no way to reach it. The scale bar also overflows by 6–7 px. D-026.
- The bottom sheet is 55vh with no drag handle or snap points. After choosing an object from the list or search it stays open over the target (finding 2).
- In landscape (844×390) the free view is 265 px tall, and the scale bar takes 60 px of it.

### 6. Search results can land out of sight (medium)

Typing in the top-bar search filters the list but keeps the panel's scroll position. With the panel scrolled to 1,067 px, a search for "mars" put the first result at −817 px, above the visible panel. It looks like "no results". D-028. Search also has no result count, and it is not a combobox: results appear in the panel, not under the box, so Arrow Down from the box does not move into them.

### 7. The ⋮ menu has no keyboard model (medium, VN-ACC-001)

The menu is marked `role="menu"` but:

- focus stays on the ⋮ button when it opens;
- Arrow keys do nothing;
- Escape does not close it (Escape goes to the camera's "release follow");
- a click outside does not close it.

It closes only by choosing an item or pressing ⋮ again. The theme item also changes its label ("Light theme" / "Dark theme"), while High contrast and Large text are checkboxes. D-027.

### 8. Light theme turns space white (medium, VN-UI-001)

`--bg` is #f3f5f9 in light, and the canvas is transparent over it. The sky turns pale grey, the stars vanish and night sides are black on white. The canvas labels and call-outs keep their dark halo, which reads as a smudge on the pale background (seen at 3440×1440 and on the phone). The chrome is what should change with the theme; space should stay dark. D-029.

### 9. Labels draw through bodies (medium, VN-SCN-003)

Looking at the Moon from 10,400 km, labels for New Horizons, Pioneer 11 and James Webb sit on the lunar disc although those objects are far behind it. The same happens at Apollo 11 from 350 km. The markers are hidden behind bodies, but their labels are not. D-030.

### 10. Smaller issues (low)

- At a landing site on the night side (Apollo 11 at 2026-12-04) the view is black with only labels: real lighting, but it reads as broken. A one-line note ("Apollo 11 is in lunar night; local sunrise in N days") or faint earthshine would explain it.
- For Earth, the info panel shows "Distance from Earth —", "Light-time from Earth —" and "Speed relative to Earth —". Rows that cannot apply could be left out.
- The time bar shows the time twice (the label "2026-12-04 16:24:04 UTC" and the date picker in the browser's 12-hour format) and the rate twice (the "1 s/s" select and the "1 s/s" text).
- The tour card overlaps the scale bar at 1280×800.
- On the ultrawide (3440×1440) the panel stays 278 px, the time bar's controls bunch in its left 740 px, the text is 14 px on a 1440 px-tall screen, and the timeline slider runs 3,400 px wide.
- The Proxima Centauri label is low contrast over the star's orange disc.
- With the panel scrolled, the Earth–Sun call-out shows through the translucent panel (`--panel` is 88% opaque), as do labels near the top bar.

## Proposal: a cohesive layout that keeps every feature

The idea: **left is "where to go", right is "what this is", the top bar holds "how it looks", and the bottom holds "when"**.

```
┌ top bar ───────────────────────────────────────────────────────────────────────┐
│ ☰  Vastness   [ Search objects ▾ ]        Scale ▾   Layers ▾   Tour   Share  ⋮ │
├──────────────┬──────────────────────────────────────────────┬──────────────────┤
│ Navigator    │                                              │ Inspector        │
│ (collapsible)│               3D view                        │ (on selection)   │
│ Views        │       (camera centres in the free area)      │ Voyager 1        │
│ ▸ Planets 9  │                                              │ read-outs        │
│ ▸ Moons 21   │                                              │ photo, facts     │
│   by planet  │                                              │ command & reply  │
│ ▸ Spacecraft │                                              │ ─ tabs when on ─ │
│ ▸ Landing    │                                              │ Space weather    │
│   by body    │                                              │ DSN · Hazard     │
│ ▸ Stars      │                                              │                  │
├──────────────┴──────────────────────────────────────────────┴──────────────────┤
│ timeline ──────────────────────────────────────────────────────────────────    │
│ 2026-12-04 16:24 UTC ▾   ⇄ « ▶ » 1 s/s ▾   Now                                 │
└────────────────────────────────────────────────────────────────────────────────┘
```

**Inspector (fixes 1 and 2).** Info moves out of the side panel into its own panel, on the right on desktop. It opens on selection and closes with ✕ or Escape. On the phone it becomes the sheet's first content (peek height shows name and two read-outs, pull up for the rest). The camera's view offset (`PerspectiveCamera.setViewOffset`, or a centre shift in the controller) centres the target in the area the panels leave free. The data panels (Space weather, DSN, Impact hazard) become inspector tabs that appear when their layer is on, so turning on a layer visibly does something.

**Navigator (fixes 1, 4 and 6).**

- Views and Objects only.
- Groups are collapsible disclosure buttons with counts ("Exoplanet hosts 160"). Sun and planets are open, everything else closed by default, and the open state is remembered in prefs.
- Moons are listed under their planet, landing sites under their body, and exoplanet hosts sorted by distance.
- Search becomes a combobox with a listbox under the box (Arrow keys, Enter, Escape; `aria-activedescendant`) that searches every group. The navigator stays a browser.
- With groups closed, the Tab path to the time bar falls from 352 stops to about 30. A "Skip to time bar" / "Skip to view" link pair covers the rest.

**Layers popover (fixes 3).** A "Layers" button in the top bar opens a popover (a sheet on the phone) with four fieldsets:

- **Draw**: Bodies, Surface textures, Markers, Labels, Orbits, Trails with its range, Distances to the Sun and Earth.
- **Objects**: Major moons, Dwarf planets, Comets and their tails, Asteroids and Kuiper belt, Exoplanet hosts.
- **Surfaces**: Topography, Surface names.
- **Data**: Space weather, Deep Space Network, Impact hazard, Heliosphere and Oort cloud.

A second tab, **Sky and quality**, holds the Sky sliders (with values), Quality and Light pulse. Checkboxes get a hanging indent. The layers' state, the URL `l=` and the prefs do not change.

**Phone (fixes 5).**

- **Top bar**: one row (☰, a search icon that expands the box, Layers, ⋮). Scale, Tour and Share move into ⋮.
- **Time bar**: two rows. The first is the time with a picker popover and Now; the second is ⇄ « ▶ » and the rate.
- **Sheet**: snap points (peek, half, full) with a drag handle. Choosing an object drops the sheet to peek, so the target is in view.
- **Large text**: every control stays on screen (D-026).

**Ultrawide.** Panel widths become `clamp(18rem, 18vw, 28rem)`, the time bar controls are centred under the view, and above 2,560 px the type grows (prefs scale).

**Menu and theme.** The ⋮ menu gets the WAI-ARIA menu-button keyboard model (D-027). The theme item becomes a radio group (Dark, Light, High contrast). The light theme leaves the 3D view dark (D-029).

Requirement impact: the inspector separates the info panel from the side panel, which changes the wording of VN-UI-001 ("a collapsible side panel (object list, info panel)"). T-151 updates it through a new revision row. VN-UI-003's layers are unchanged, only regrouped.

## Defects logged

| ID | Sev | Summary |
|---|---|---|
| D-025 | med | The camera centres the target in the full window; with the panel or sheet open, the target and its call-outs sit under it |
| D-026 | med | Phone: "Now" clipped (off-screen with large text), and the scale bar overflows |
| D-027 | med | The ⋮ menu: no focus move, no Arrow keys, Escape and outside clicks do not close it |
| D-028 | med | Search keeps the panel's scroll, so results can land above the visible panel |
| D-029 | med | The light theme makes the 3D sky pale: stars vanish, labels smear |
| D-030 | low | Labels of objects behind a body draw over its disc |

## Follow-up slices (PLAN Next)

In order:

1. T-156: the ⋮ menu keyboard model and search scrolling into view (D-027, D-028). These are the fixes that survive the redesign.
2. T-159: the visual design pass (tokens, shared panel components, a first-launch card), following the session 48 mock-up.
3. T-151: the inspector and the camera view offset (D-025).
4. T-152: the layers popover.
5. T-153: the navigator.
6. T-154: the phone layout, which includes D-026.
7. T-155: ultrawide and small issues.
8. T-157: a dark sky in the light theme (D-029).
9. T-158: label occlusion (D-030).

Files and tests for each are in agent/PLAN.md.
