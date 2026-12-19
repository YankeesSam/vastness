// T-123 (VN-EXT-021): the NASA Image and Video Library items shown in each catalogue spacecraft's info panel, chosen
// by hand from images-api.nasa.gov searches on 2026-12-03: the spacecraft itself (photo or NASA illustration), its
// launch or assembly, and a signature result where the library has one. Only NASA-made items: ESA's Rosetta and JUICE
// images in the library carry ESA copyright, so Rosetta has none and JUICE only its NASA-built RIME transmitter.
// `title` replaces the library's title where that is only the NASA ID (Ames's Pioneer scans).

export interface WantedImage {
  id: string;
  title?: string;
  /** T-262: replaces the library's credit where it is malformed ("NASA\ Tony Gray") or truncated. */
  credit?: string;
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
  // T-211 (VN-EXT-021 rev T, W-081): natural bodies, photographed by the probes that visited them (or, for comets
  // no NASA probe met, from the Space Station, a Shuttle or the ground by NASA photographers), chosen from
  // images-api.nasa.gov on 2026-12-09. NASA-made only: Juno citizen-science processings (CC BY-NC-SA) and ESA's Giotto
  // Halley, Rosetta 67P and JAXA's Itokawa and Ryugu are left out; Haumea, Makemake, Eris, Pons-Brooks, Larissa and Thebe (its one image is too small) have none.
  [10]: [{ id: "GSFC_20171208_Archive_e002035", title: "The Sun's full disk on 21 June 2010 (SDO)" }],
  [199]: [{ id: "PIA15162" }], // MESSENGER
  [299]: [{ id: "PIA00104" }, { id: "PIA00271" }], // Magellan radar
  [399]: [
    { id: "as17-148-22727", title: "The Blue Marble: Earth from Apollo 17, 7 December 1972" },
    { id: "PIA23645" },
  ],
  [301]: [{ id: "PIA13517" }, { id: "PIA00405" }], // LRO, Galileo
  [401]: [{ id: "PIA10368" }], // Phobos, HiRISE
  [402]: [{ id: "PIA11826" }], // Deimos, HiRISE
  [499]: [{ id: "PIA00407" }], // Viking
  [599]: [{ id: "PIA04866" }, { id: "PIA02873" }], // Cassini
  [501]: [{ id: "PIA02308" }], // Galileo
  [502]: [{ id: "PIA19048" }, { id: "PIA03526" }], // Galileo
  [503]: [{ id: "PIA00716" }, { id: "PIA24681" }], // Galileo, Juno
  [504]: [{ id: "PIA03456" }], // Galileo
  [505]: [{ id: "PIA02532" }], // Galileo
  [699]: [{ id: "PIA06193" }], // Cassini
  [601]: [{ id: "PIA12570" }], // Cassini
  [602]: [{ id: "PIA07800" }, { id: "PIA18435" }], // Cassini
  [603]: [{ id: "PIA07738" }],
  [604]: [{ id: "PIA19653" }, { id: "PIA12827" }],
  [605]: [{ id: "PIA07763" }],
  [606]: [{ id: "PIA19658" }],
  [608]: [{ id: "PIA11608" }],
  [609]: [{ id: "PIA06064" }],
  [610]: [{ id: "PIA12714" }],
  [611]: [{ id: "PIA09813" }],
  [616]: [{ id: "PIA12593" }],
  [617]: [{ id: "PIA12732" }],
  [799]: [{ id: "PIA18182" }], // Voyager 2
  [701]: [{ id: "PIA01534" }],
  [702]: [{ id: "PIA00040" }],
  [703]: [{ id: "PIA00039" }],
  [704]: [{ id: "PIA00034" }],
  [705]: [{ id: "PIA18185" }],
  [899]: [{ id: "PIA01492", title: "Neptune from Voyager 2, 1989" }],
  [801]: [{ id: "PIA00317" }],
  [808]: [{ id: "PIA00062", title: "Proteus (1989N1) from Voyager 2" }],
  [999]: [{ id: "PIA19952" }], // New Horizons
  [901]: [{ id: "PIA19968" }],
  [20000001]: [{ id: "PIA21906" }], // Dawn
  [20000004]: [{ id: "PIA15678" }], // Dawn
  [20000433]: [{ id: "PIA02923" }], // NEAR Shoemaker
  [20101955]: [{ id: "2019-02-25_regolith_image_compilation" }], // OSIRIS-REx
  [1000025]: [{ id: "PIA17741" }], // Encke from MESSENGER
  [1000093]: [{ id: "PIA02142" }], // Deep Impact
  [1000107]: [{ id: "PIA05571" }], // Stardust
  [1000132]: [{ id: "sts083-410-009" }], // Hale-Bopp from Columbia
  [1003667]: [{ id: "NHQ202007180001" }], // NEOWISE and the ISS
  [1003913]: [{ id: "iss072e027484" }], // Tsuchinshan-ATLAS from the ISS
  // T-262 (VN-EXT-036): the sweep of every spacecraft, satellite, hardware and landing site that had none, chosen
  // from images-api.nasa.gov on 2026-12-19. Still NASA-made only; the agencies' own terms are in EXCLUDED below and in
  // docs/DATA_SOURCES.md. Lunar sites seen from LRO (NASA/GSFC/ASU), Mars sites from MRO (HiRISE).
  [-74]: [{ id: "PIA07245" }, { id: "PIA04143" }], // MRO
  [-202]: [{ id: "PIA17487" }, { id: "201311180003HQ" }], // MAVEN
  [-203]: [{ id: "PIA12028" }, { id: "KSC-07PD-2590", credit: "NASA/Tony Gray" }], // Dawn
  [-236]: [{ id: "PIA18145" }, { id: "PIA18148" }], // MESSENGER
  [-2]: [{ id: "PIA04594" }], // Mariner 2
  [-6]: [{ id: "ARC-1982-AC82-0178", title: "The Pioneer family: Pioneers 6 to 13 (painting by Fornalski)" }],
  [-55]: [
    {
      id: "90PC-1357",
      title: "Ulysses and its upper stages moved into the payload canister at Kennedy, August 1990",
      credit: "NASA/KSC",
    },
  ],
  [-135]: [{ id: "PIA25329" }, { id: "NHQ202111230020" }], // DART
  [-1023]: [{ id: "art001e000672" }, { id: "art001e001715" }], // Artemis I Orion
  [-144]: [{ id: "KSC-20200120-PH-JBS01_0089" }], // Solar Orbiter, NASA photographer
  [-125544]: [{ id: "iss072e316172" }], // ISS
  [-120580]: [{ id: "s125e011768" }], // Hubble
  [-151850]: [{ id: "KSC-20220301-PH-KLS01_0054", title: "GOES-T (GOES-18) lifts off on an Atlas V, 1 March 2022" }],
  [-160133]: [{ id: "KSC-20240613-PH-JBS01_0025", title: "GOES-U (GOES-19) encapsulated for launch, June 2024" }],
  [-142915]: [{ id: "KSC-20170818-PH_KLS01_0059", title: "TDRS-M (TDRS-13) lifts off on an Atlas V, 18 August 2017" }],
  [-149260]: [{ id: "KSC-20210927-PH-KLS03_0018" }], // Landsat 9
  [-143013]: [
    { id: "VAFB-20171118-PH_KLS01_0015", title: "JPSS-1 (NOAA-20) lifts off on a Delta II, 18 November 2017" },
  ],
  [-399080]: [{ id: "as08-16-2584" }], // Apollo 8 S-IVB
  [-399090]: [{ id: "as9-19-2919" }], // Apollo 9 S-IVB with LM-3
  [-399101]: [{ id: "as10-34-5112" }], // Snoopy
  [8000002]: [{ id: "PIA00460" }], // Venera 8 site, Magellan radar
  [8000012]: [{ id: "PIA02976" }, { id: "PIA12910" }], // Surveyor 1
  [8000015]: [{ id: "PIA02978" }, { id: "PIA12977" }], // Surveyor 5
  [8000016]: [{ id: "PIA12978" }], // Surveyor 6
  [8000020]: [{ id: "PIA12984", title: "Luna 16's descent stage seen by LRO" }],
  [8000021]: [{ id: "PIA12967", title: "Luna 17, which carried Lunokhod 1, seen by LRO" }],
  [8000024]: [{ id: "PIA12960", title: "Luna 20's descent stage seen by LRO" }],
  [8000027]: [{ id: "PIA12976" }], // Luna 21
  [8000036]: [
    { id: "KSC-20250114-PH-KLS01_0033", title: "Blue Ghost Mission 1 on its Falcon 9 before launch, 14 January 2025" },
  ],
  [8000040]: [{ id: "PIA19107" }], // Beagle 2, HiRISE
  [8000047]: [{ id: "PIA24914" }], // Zhurong, HiRISE
  [8000048]: [{ id: "PIA06998" }], // the Huygens probe from Cassini
  [8000050]: [{ id: "PIA03145" }], // NEAR's last images
  [8000053]: [{ id: "jsc2024e006057", credit: "NASA/Erika Blumenfeld & Joseph Aebersold" }], // Nightingale's sample in the TAGSAM head
};

// T-262 (VN-EXT-036): every spacecraft, satellite, hardware and landing site with no image, and why. Terms read
// 2026-12-19: ESA's website terms allow personal, non-commercial copying only (images marked CC BY-SA 3.0 IGO are
// share-alike, outside ADR-0006 without the user's approval); CNSA asks for written permission; ISRO allows
// reproduction with acknowledgement but names no licence (outside ADR-0006 without approval); JAXA's policy page
// refused the request (HTTP 403), so its terms are unchecked; IKI/Roscosmos state no licence, and the reprocessed
// Venera panoramas are third-party work; the commercial landers' and SpaceX's images are the companies'.
export const EXCLUDE_REASON = {
  esa: "ESA terms: personal, non-commercial use only; CC BY-SA 3.0 IGO items need the user's approval (ADR-0006)",
  cnsa: "CNSA asks for written permission; no NASA-made image found",
  isro: "ISRO allows reproduction with credit but names no licence (needs the user's approval, ADR-0006); no NASA-made image found",
  jaxa: "JAXA's terms could not be read (policy page refused, HTTP 403); no NASA-made image found",
  iki: "IKI/Roscosmos state no licence; reprocessed panoramas are third-party work; no NASA-made image found",
  company: "the company's own images; no NASA-made image found",
  none: "no NASA-made image found in the library",
} as const;

export const EXCLUDED: Record<number, keyof typeof EXCLUDE_REASON> = {
  [-226]: "esa", // Rosetta
  [-41]: "esa", // Mars Express (MGS saw it, but that image is a few pixels)
  [-121]: "esa", // BepiColombo
  [-91]: "esa", // Hera
  [-37]: "jaxa", // Hayabusa2
  [-9901491]: "cnsa", // Tianwen-1
  [-20]: "none", // Pioneer 8 (the Pioneer family painting is shown with Pioneer 6)
  [-111]: "none", // ICE
  [-148274]: "cnsa", // Tiangong
  [-149155]: "company", // Starlink
  [-156287]: "company",
  [-164157]: "company",
  [-141836]: "jaxa", // Himawari-9 (JMA)
  [-154743]: "esa", // Meteosat-12 (EUMETSAT)
  [-143205]: "company", // Tesla Roadster
  [-399100]: "none", // Apollo 10 S-IVB
  [-399110]: "none", // Apollo 11 S-IVB
  [-399120]: "none", // Apollo 12 S-IVB
  [-54054450]: "none", // Surveyor 2 Centaur
  [8000001]: "iki", // Venera 7
  [8000003]: "iki",
  [8000004]: "iki",
  [8000005]: "iki",
  [8000006]: "iki",
  [8000007]: "iki",
  [8000008]: "iki",
  [8000009]: "iki", // Vega 1
  [8000010]: "iki",
  [8000011]: "iki", // Luna 9
  [8000013]: "iki", // Luna 13
  [8000028]: "iki", // Luna 24
  [8000029]: "cnsa", // Chang'e 3
  [8000030]: "cnsa",
  [8000031]: "cnsa",
  [8000035]: "cnsa", // Chang'e 6
  [8000032]: "isro", // Chandrayaan-3
  [8000033]: "jaxa", // SLIM
  [8000051]: "jaxa", // Hayabusa
  [8000052]: "jaxa", // Tamatebako
  [8000034]: "company", // IM-1
  [8000049]: "esa", // Philae
};
