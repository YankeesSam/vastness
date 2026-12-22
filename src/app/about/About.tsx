import { LIMB_EXAGGERATION } from "../../core/atmosphere";
import { useEffect, useRef } from "react";
import { LEAP_SECONDS_SOURCE, LEAP_SECONDS_VALID_UNTIL } from "../../core/time/leap-seconds";
import { buildInfo } from "../build-info";
import styles from "./About.module.css";

// VN-UI-004: version, commit, data dates, licences, attributions. The Horizons date fills in once the ephemeris
// manifest (T-018) exists.
export function About({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // handled: the camera keeps following
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="about-title">About Vastness</h2>
        <p>The solar system and its spacecraft, positioned from NASA/JPL Horizons data.</p>
        <dl className={styles.facts}>
          <dt>Version</dt>
          <dd>{buildInfo.version}</dd>
          <dt>Commit</dt>
          <dd>
            <code>{buildInfo.commit}</code>
          </dd>
          <dt>Built from</dt>
          <dd>{buildInfo.commit_time}</dd>
          <dt>Horizons retrieval</dt>
          <dd>no ephemerides generated yet</dd>
          <dt>Leap-second table</dt>
          <dd>
            {LEAP_SECONDS_SOURCE}, known until {LEAP_SECONDS_VALID_UNTIL}
          </dd>
        </dl>
        <h3>Licences</h3>
        <p>
          Vastness is licensed under the Apache-2.0 licence: <a href="LICENSE">LICENSE</a>, <a href="NOTICE">NOTICE</a>.
          Bundled packages: <a href="THIRD_PARTY_NOTICES.txt">third-party notices</a>.
        </p>
        <h3>Attributions</h3>
        <p>
          Positions come from the JPL Horizons System (NASA/JPL Horizons, Jet Propulsion Laboratory, California
          Institute of Technology). Vastness is not affiliated with or endorsed by NASA or JPL.
        </p>
        <p>
          Constellation figures and names from d3-celestial, Copyright (c) 2015, Olaf Frohn (BSD 3-Clause,{" "}
          <a href="stars/constellations-LICENSE.txt">licence</a>); boundaries from Davenhall and Leggett (1989, VizieR
          VI/49). Stars from the Yale Bright Star Catalogue, 5th revised edition (Hoffleit and Warren), via NASA
          HEASARC. The stellar neighbourhood uses data from the European Space Agency (ESA) mission{" "}
          <a href="https://www.cosmos.esa.int/gaia">Gaia</a> (DR3), processed by the Gaia Data Processing and Analysis
          Consortium (DPAC); funding for the DPAC has been provided by national institutions, in particular the
          institutions participating in the Gaia Multilateral Agreement. Named neighbour stars: this research has made
          use of the SIMBAD database, operated at CDS, Strasbourg, France; their angular diameters from the JMMC
          Measured Stellar Diameters Catalogue (Duvert 2016) through the VizieR catalogue access tool, CDS. Exoplanets:
          this research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of
          Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet
          Exploration Program. Saturn&apos;s rings from the NASA NSSDCA Saturnian Rings Fact Sheet. Milky Way:{" "}
          <a href="https://www.eso.org/public/images/eso0932a/">The Milky Way panorama</a>, ESO/S. Brunier (CC BY 4.0),
          reprojected to the ecliptic for this app.
        </p>
        <p>
          Planet textures by <a href="https://www.solarsystemscope.com/textures/">Solar System Scope</a>{" "}
          (solarsystemscope.com), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, based on NASA
          data. Moon maps from <a href="https://github.com/nasa/NASA-3D-Resources">NASA 3D Resources</a>. Phobos&apos;s
          shape from R. W. Gaskell&apos;s model in the NASA Planetary Data System (Small Bodies Node); comet 67P&apos;s
          from ESA/Rosetta/OSIRIS (SPC SHAP5, NASA PDS and ESA PSA). Pluto and Charon maps from NASA/JHUAPL/SwRI New
          Horizons, Ceres from NASA/JPL-Caltech/UCLA/MPS/DLR/IDA Dawn, mosaics by the USGS Astrogeology Science Center;
          Triton and the Uranian moons from NASA/JPL Voyager 2, mosaics by the USGS Astrogeology Science Center. Deimos
          (P. C. Thomas), Amalthea, Thebe, Larissa and Proteus (P. J. Stooke), Janus, Epimetheus, Prometheus and Pandora
          (P. C. Thomas, Cassini ISS) and Phoebe (R. W. Gaskell) shapes from the NASA Planetary Data System (Small
          Bodies Node). Body orientation from the IAU WGCCRE 2015 rotation models (Archinal et al. 2018; the moons,
          Pluto and 67P as transcribed in NAIF&apos;s pck00011; Ceres from the Dawn mission&apos;s final model).
        </p>
        <p>
          Small-body orbits from <a href="https://www.minorplanetcenter.org/iau/MPCORB/MPCORB.DAT">MPCORB</a>, provided
          by the International Astronomical Union&apos;s Minor Planet Center (
          <a href="smallbodies/MPCORB-HEADER.txt">its header and terms</a>).
        </p>
        <p>
          Topography: Mercury MESSENGER global DEM (USGS Astrogeology, NASA/JHUAPL/ASU); Venus Magellan GTDR
          (NASA/JPL/MIT, USGS Astrogeology); Moon LRO LOLA and Mars MGS MOLA (NASA/GSFC, PDS Geosciences Node); Earth
          ETOPO 2022 (NOAA National Centers for Environmental Information).
        </p>
        <p>
          Spacecraft models from <a href="https://github.com/nasa/NASA-3D-Resources">NASA 3D Resources</a> (NASA and its
          contributors), reduced for this app. Voyager 1 and 2 turn by their measured attitude from{" "}
          <a href="https://naif.jpl.nasa.gov/">NASA/JPL NAIF</a> SPICE C-kernels (made at JPL from the Voyager SEDRs)
          where these cover the date; otherwise, and for the other spacecraft, attitudes are conventional, not measured.
        </p>
        <p>
          Surface names from the <a href="https://planetarynames.wr.usgs.gov/">Gazetteer of Planetary Nomenclature</a>{" "}
          (IAU Working Group for Planetary System Nomenclature and USGS).
        </p>
        <p>
          Space weather: CMEs, storms and shocks from NASA DONKI (Community Coordinated Modeling Center, NASA GSFC); CME
          mass and energy from the SOHO/LASCO CME catalog (CDAW Data Center, NASA and The Catholic University of
          America, with the Naval Research Laboratory; SOHO is an ESA and NASA project); solar wind and Kp from NOAA
          SWPC. Sun images courtesy of NASA/SDO and the AIA, EVE, and HMI science teams; the far side of 2011-2014
          courtesy of STEREO/SECCHI consortium; rendered by Helioviewer.org. Solar region summaries and the SESC daily
          sunspot number from NOAA SWPC, prepared jointly with the U.S. Air Force.
        </p>
        <p>
          Daily true-colour Earth (VIIRS on Suomi NPP and NOAA-20, MODIS on Terra) from{" "}
          <a href="https://www.earthdata.nasa.gov/data/tools/gibs">NASA GIBS</a>, on a set of shipped days: We
          acknowledge the use of imagery provided by services from NASA&apos;s Global Imagery Browse Services (GIBS),
          part of NASA&apos;s Earth Science Data and Information System (ESDIS).
        </p>
        <p>
          Jupiter, Saturn, Uranus and Neptune as they looked in the year shown (or the nearest year observed): global
          maps from Hubble&apos;s Outer Planet Atmospheres Legacy (
          <a href="https://archive.stsci.edu/hlsp/opal">OPAL</a>), NASA/ESA/STScI, A. Simon (NASA GSFC) and the OPAL
          team, CC BY 4.0. This work used data acquired from the NASA/ESA HST Space Telescope, associated with OPAL
          program (PI: Simon, GO13937), and archived by the Space Telescope Science Institute, which is operated by the
          Association of Universities for Research in Astronomy, Inc., under NASA contract NAS 5-26555. All maps are
          available at <a href="http://dx.doi.org/10.17909/T9G593">doi:10.17909/T9G593</a>.
        </p>
        <p>
          Earth&apos;s city lights from NASA Earth Observatory&apos;s{" "}
          <a href="https://earthobservatory.nasa.gov/features/NightLights">Black Marble 2016</a> (Suomi NPP VIIRS
          day-night band). The atmospheric glow on the limbs of Earth, Venus, Mars and Titan follows each
          atmosphere&apos;s scale height, drawn {LIMB_EXAGGERATION} times thicker than it is so that it can be seen.
        </p>
        <p>
          Full-disc Earth images in Earth&apos;s panel from NASA&apos;s <a href="https://epic.gsfc.nasa.gov/">EPIC</a>{" "}
          camera on NOAA&apos;s DSCOVR spacecraft, courtesy of the NASA EPIC Team.
        </p>
        <p>
          Mission images in spacecraft panels from the{" "}
          <a href="https://images.nasa.gov/">NASA Image and Video Library</a>, each credited with its NASA ID.
        </p>
        <p>
          Deep Space Network activity from <a href="https://eyes.nasa.gov/dsn/dsn.html">DSN Now</a> (NASA/JPL-Caltech),
          one snapshot taken when the app was built. Voyager and Parker Solar Probe measurements from NASA{" "}
          <a href="https://cdaweb.gsfc.nasa.gov/">CDAWeb</a> (Space Physics Data Facility, NASA GSFC; COHOWeb merged
          hourly data from the spacecraft instrument teams); Galileo&apos;s magnetometer from the NASA Planetary Data
          System (<a href="https://pds-ppi.igpp.ucla.edu/">PPI node</a>); Juno&apos;s and Rosetta&apos;s magnetometers
          through <a href="https://amda.irap.omp.eu/">CDPP AMDA</a> (IRAP, CNES), from NASA PDS and the Rosetta RPC
          team.
        </p>
        <p>
          Impact risk, new near-Earth objects and fireballs from NASA/JPL&apos;s Center for Near Earth Object Studies (
          <a href="https://cneos.jpl.nasa.gov/">CNEOS</a>): Sentry, Scout and the fireball reports; orbit uncertainties
          from the JPL Small-Body Database; fetched when the app was built.
        </p>
        <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
