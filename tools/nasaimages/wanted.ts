// T-123 (VN-EXT-021): the NASA Image and Video Library items shown in each catalogue spacecraft's info panel, chosen
// by hand from images-api.nasa.gov searches on 2026-12-03: the spacecraft itself (photo or NASA illustration), its
// launch or assembly, and a signature result where the library has one. Only NASA-made items: ESA's Rosetta and JUICE
// images in the library carry ESA copyright, so Rosetta has none and JUICE only its NASA-built RIME transmitter.
// `title` replaces the library's title where that is only the NASA ID (Ames's Pioneer scans).

export interface WantedImage {
  id: string;
  title?: string;
}

export const WANTED: Record<number, WantedImage[]> = {
  [-31]: [{ id: "PIA21746" }, { id: "PIA00452" }, { id: "PIA04927" }],
  [-32]: [{ id: "PIA22915" }, { id: "PIA21744" }],
  [-98]: [{ id: "PIA20202" }, { id: "PIA22190" }],
  [-96]: [{ id: "NHQ201808120017" }],
  [-61]: [{ id: "PIA20704" }, { id: "201108050008HQ" }],
  [-159]: [{ id: "PIA24321" }, { id: "PIA25125" }],
  [-28]: [{ id: "PIA24025" }],
  [-49]: [{ id: "NHQ202110160009" }, { id: "KSC-20210901-PH-GEB01_0002" }],
  [-255]: [{ id: "PIA24473" }, { id: "KSC-20220503-PH-ILW01_0062" }],
  [-64]: [{ id: "KSC-20160907-PH_KLS01_0147" }, { id: "NHQ202309240007" }],
  [-85]: [{ id: "PIA18163" }, { id: "GSFC_20171208_Archive_e000496" }],
  [-1176]: [{ id: "ACD22-0003-003" }],
  [-170]: [{ id: "GSFC_20171208_Archive_e000357" }],
  [-23]: [
    { id: "ARC-1972-AC72-2135", title: "Pioneer 10 at Cape Kennedy being readied for launch" },
    { id: "ARC-1973-AC73-4247", title: "Pioneer 10 passing Jupiter (painting by Rick Guidice)" },
  ],
  [-24]: [{ id: "9139575", title: "Launch of Pioneer 11 on an Atlas-Centaur, 5 April 1973" }],
  [-77]: [{ id: "PIA18176" }, { id: "S89-48714" }, { id: "PIA00708" }],
  [-82]: [{ id: "PIA22766" }, { id: "PIA04603" }, { id: "PIA17172" }],
  // T-139 (VN-EXT-030): landing sites (IDs from data/landings.json), chosen from images-api.nasa.gov searches on
  // 2026-12-04: the lander or rover on the ground, or its view. NASA-made only; the Soviet, Chinese, Indian, Japanese,
  // commercial and ESA landers have none here. Curiosity and Perseverance also get recent raw images (raw.ts).
  [8000014]: [{ id: "as12-48-7121" }], // Surveyor 3
  [8000017]: [{ id: "PIA02977" }], // Surveyor 7
  [8000018]: [{ id: "as11-40-5902" }, { id: "as11-40-5863" }], // Apollo 11
  [8000019]: [{ id: "AS12-48-7133" }], // Apollo 12
  [8000022]: [{ id: "as14-66-9233" }], // Apollo 14
  [8000023]: [{ id: "as15-86-11603" }], // Apollo 15
  [8000025]: [{ id: "as16-113-18339" }], // Apollo 16
  [8000026]: [{ id: "AS17-134-20384" }], // Apollo 17
  [8000037]: [{ id: "PIA00381" }, { id: "PIA03164" }], // Viking 1
  [8000038]: [{ id: "PIA00568" }, { id: "PIA00573" }], // Viking 2
  [8000039]: [{ id: "PIA00998" }], // Mars Pathfinder and Sojourner
  [8000041]: [{ id: "PIA03250" }], // Spirit
  [8000042]: [{ id: "PIA05633" }, { id: "PIA13667" }], // Opportunity
  [8000043]: [{ id: "PIA10701" }], // Phoenix
  [8000044]: [{ id: "PIA24543" }], // Curiosity
  [8000045]: [{ id: "PIA22876" }, { id: "PIA25287" }], // InSight
  [8000046]: [{ id: "PIA24542" }, { id: "PIA24744" }], // Perseverance
};
