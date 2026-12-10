# "How vast is it?" tour text

The text of the guided tour (VN-SCL-006). Each `## id` is one step; its `### line` is the step's title and the
paragraph under it the text shown. Words in braces, such as `{heliopause_au}`, are filled in by the app from its
data (src/app/tour/steps.ts names each one); any other brace is an error the tests catch. `## proxima-compare` is not
a step: it is added to the end of `proxima` once the spacecraft speeds have been worked out from the ephemeris.

Draft of 2026-12-09 for review: edit the wording freely; keep the ids and the braces.

## light-earth

### Light leaves the Sun

The ring spreading out from the Sun travels at the speed of light, 300,000 km every second. Even so it needs 8 minutes and 20 seconds to cross the 150 million km to Earth: the sunlight you see left the Sun that long ago. Time here runs at one minute per second.

## light-neptune

### Out to Neptune

Neptune is 30 times farther from the Sun than Earth. The same light needs about 4 hours to get there, and the whole time it crosses almost nothing. Time now runs at one hour per second.

## planet-gaps

### Planets beside the gaps

Jupiter, the largest planet, is 143,000 km across, eleven Earths wide. Yet about 5,400 Jupiters would fit side by side between it and the Sun. At true scale every planet on this screen is smaller than a single pixel: the solar system is almost all gap.

## voyager-signal

### Voyager 1's signal

Voyager 1, launched in 1977, is the farthest spacecraft from Earth and still sending. Its radio signal, travelling at the speed of light, takes many hours to reach us; from late 2026 it takes more than a whole day.

## heliopause

### Past the heliopause

About {heliopause_au} out, the wind from the Sun gives way to the thin gas between the stars. That boundary is the heliopause: Voyager 1 crossed it in 2012 and Voyager 2 in 2018. The shells mark the termination shock, the heliopause and the bow wave ahead of them.

## oort-cloud

### The Oort cloud

Much farther out, from about {oort_inner_au} to {oort_outer_au} ({oort_outer_ly} light-years), a vast cloud of icy bodies is thought to surround the Sun, the source of the long-period comets. No one has seen it directly: the points are a model of where those bodies would be.

## proxima

### The nearest star

Proxima Centauri, a small red star, is {proxima_ly} light-years away: its light takes {proxima_light} to reach us.

## proxima-compare

Voyager 1, moving out at {voyager_kms} km/s, would need {voyager_years}. Even Parker Solar Probe at its record {parker_kms} km/s, reached close to the Sun in December 2024, would need {parker_years}.

## alpha-centauri

### Alpha Centauri

Proxima's neighbours Alpha Centauri A and B, two stars much like the Sun orbiting each other, are {alpha_ly} light-years away, and Proxima is bound to the pair. Beyond them lie hundreds of billions more stars in our galaxy alone.
