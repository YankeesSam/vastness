import { PRESETS, presetCamera, type PresetId } from "../camera/presets";
import { CSP } from "./csp";
import { FRAGMENT_VERSION, encodeCamera } from "./fragment";

// VN-WEB-005: social preview. Open Graph and Twitter card tags for the app page, and for each preset view a small
// static page (p/<id>.html, written by the build) with its own card and image (public/og/<id>.png, rendered by
// scripts/og-images.mjs) that sends the visitor on into the app at that view. Crawlers run no script and never see
// a fragment, so a preset can only have its own card through a page of its own. Card URLs must be absolute.

/** Where the site is published (the Pages address until the custom domain, VN-WEB-004); VASTNESS_SITE_URL overrides. */
export const SITE_URL = "https://yankeessam.github.io/vastness/";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const NAME = "Vastness";
const DESCRIPTION = "The solar system and its spacecraft, positioned from NASA/JPL Horizons data.";

const PRESET_TEXT: Record<PresetId, string> = {
  system: "The Sun and the eight planets out to Neptune, seen from above.",
  inner: "Mercury, Venus, Earth and Mars on their orbits around the Sun.",
  outer: "Jupiter, Saturn, Uranus and Neptune, out to 30 AU.",
  heliopause: "Voyager 1 and 2 beyond the heliopause, the edge of the Sun's wind.",
  "earth-moon": "Earth and the Moon, and the spacecraft between them.",
};

const escape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function tags(card: { title: string; description: string; url: string; image: string; alt: string }): string {
  const rows: [string, string, string][] = [
    ["property", "og:type", "website"],
    ["property", "og:site_name", NAME],
    ["property", "og:title", card.title],
    ["property", "og:description", card.description],
    ["property", "og:url", card.url],
    ["property", "og:image", card.image],
    ["property", "og:image:width", String(OG_WIDTH)],
    ["property", "og:image:height", String(OG_HEIGHT)],
    ["property", "og:image:alt", card.alt],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", card.title],
    ["name", "twitter:description", card.description],
    ["name", "twitter:image", card.image],
    ["name", "twitter:image:alt", card.alt],
  ];
  return rows.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escape(value)}" />`).join("\n    ");
}

/** The card tags for the app page (index.html): the whole-system image. */
export function indexTags(site: string): string {
  return tags({
    title: NAME,
    description: DESCRIPTION,
    url: site,
    image: `${site}og/system.png`,
    alt: "The solar system in Vastness: the Sun and the planets on their orbits.",
  });
}

/** The app's fragment for a preset: version and camera only, so time and layers start as usual. */
export function presetFragment(id: PresetId): string {
  return `v=${FRAGMENT_VERSION}&c=${encodeCamera(presetCamera(id))}`;
}

/** p/<id>.html: the preset's card, then on into the app (a refresh, no script, and a link for anything that stops). */
export function presetPage(id: PresetId, site: string): string {
  const p = PRESETS.find((x) => x.id === id)!;
  const title = `${p.name} - ${NAME}`;
  const target = `../#${presetFragment(id)}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escape(PRESET_TEXT[id])}" />
    ${tags({
      title,
      description: PRESET_TEXT[id],
      url: `${site}p/${id}.html`,
      image: `${site}og/${id}.png`,
      alt: `${p.name} in Vastness`,
    })}
    <meta http-equiv="refresh" content="0; url=${target}" />
    <title>${escape(title)}</title>
  </head>
  <body>
    <p><a href="${target}">${escape(title)}</a></p>
  </body>
</html>
`;
}
