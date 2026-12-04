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
};
