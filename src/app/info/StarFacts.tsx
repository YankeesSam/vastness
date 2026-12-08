import { useEffect, useState } from "react";
import { isSafeUrl } from "../../core/catalog/schema";
import {
  companionsOf,
  isBlackHole,
  neighbourById,
  neighbourDistance,
  neighbourLuminosity,
  neighbourObjects,
  neighbourRadiusKm,
  type Companion,
  type Neighbour,
} from "../../core/neighbours";
import {
  archiveUrl,
  discoveryText,
  exoHostObjects,
  EXOPLANETS_RETRIEVED,
  periodText,
  planetsOf,
  sizeText,
} from "../../core/exoplanets";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-144 (VN-EXT-032): the info panel's facts for a neighbour star (or Gaia BH1): spectral type and distance (SIMBAD),
// radius from the measured angular diameter (JMDC) and the parallax, effective temperature (median of SIMBAD's
// values since 2000), luminosity from the two, and the sources linked. In place of the solar-system read-outs.
// T-108 (VN-EXT-014): a star with known planets lists them (NASA Exoplanet Archive); a star-field host's distance and
// temperature come from the archive too. T-183: a radius from a cited paper where no diameter was measured. T-184: the
// star's companions where it is one of a binary or multiple system, each where it is at the date shown, chosen with a
// click like any object.

const R_SUN_KM = 695_700;
const SIG3 = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3, minimumSignificantDigits: 3 });
const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const KM = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });

const ARCSEC = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3, minimumSignificantDigits: 3 });
/** How often the companions' places are recomputed, ms (they move by arcseconds over years). */
const COMPANIONS_INTERVAL_MS = 1000;

const SOURCES = new Map([...neighbourObjects(), ...exoHostObjects()].map((o) => [o.id, o.sources]));

/** "11.2″ at 57°, 30.0 au apart across the line of sight". */
export const companionText = (c: Companion): string =>
  `${ARCSEC.format(c.rhoArcsec)}″ at ${Math.round(c.thetaDeg) % 360}°, ${ARCSEC.format(c.au)} au apart across the line of sight`;

/** Selects an object and flies the camera there, as choosing one anywhere does (VN-CAM-002). */
function choose(id: number): void {
  viewStore.getState().select(id);
  viewStore.getState().setTarget(id);
}

function useCompanions(star: Neighbour): Companion[] {
  const [list, setList] = useState(() => companionsOf(star, viewStore.getState().t));
  useEffect(() => {
    const update = () => setList(companionsOf(star, viewStore.getState().t));
    update();
    const timer = setInterval(update, COMPANIONS_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [star]);
  return list;
}

export function StarFacts({ star }: { star: Neighbour }) {
  const r = neighbourRadiusKm(star);
  const companions = useCompanions(star);
  const refs = [...new Set(companions.flatMap((c) => (c.orbit ? [c.orbit.ref] : [])))];
  const l = neighbourLuminosity(star);
  const links = (SOURCES.get(star.id) ?? []).filter((s) => isSafeUrl(s.url));
  const planets = planetsOf(star.id);
  return (
    <>
      <dl className={styles.readouts} aria-label="Star facts">
        <dt>Spectral type</dt>
        <dd>{star.spType}</dd>
        <dt>Distance from the Sun</dt>
        <dd>
          {neighbourDistance(star)}
          <small className={styles.note}>
            {star.exoHost
              ? "From the NASA Exoplanet Archive (its adopted distance, mostly from Gaia)."
              : star.primary !== undefined
                ? `From ${neighbourById(star.primary)?.name ?? "its primary"}'s parallax, ${star.plxMas} mas (SIMBAD): one distance for the system.`
                : `From its parallax, ${star.plxMas} mas (SIMBAD).`}
          </small>
        </dd>
        {isBlackHole(star) && (
          <>
            <dt>Companion</dt>
            <dd>
              A black hole of about 9.6 solar masses, found from this star's orbit around it in the Gaia data
              <small className={styles.note}>El-Badry et al. 2023, MNRAS 518, 1057.</small>
            </dd>
          </>
        )}
        {companions.length > 0 && (
          <>
            <dt>Companions</dt>
            <dd>
              <ul className={styles.list} aria-label="Companions">
                {companions.map((c) => (
                  <li key={c.star.id}>
                    <button type="button" onClick={() => choose(c.star.id)}>
                      {c.star.name}
                    </button>
                    {": "}
                    {companionText(c)}
                  </li>
                ))}
              </ul>
              <small className={styles.note}>
                At the date shown; position angle from north through east.{" "}
                {refs.length > 0
                  ? `By the orbit${refs.length === 1 ? "" : "s"} of the Sixth Orbit Catalog (WDS ORB6: ${refs.join(", ")})${companions.some((c) => !c.orbit) ? "; the rest from their catalogue positions (SIMBAD)" : ""}.`
                  : "From their catalogue positions (SIMBAD)."}
              </small>
            </dd>
          </>
        )}
        <dt>Radius</dt>
        <dd>
          {r !== null && star.diameter ? (
            <>
              {SIG3.format(r / R_SUN_KM)} R☉ ({KM.format(r)} km)
              <small className={styles.note}>
                From its angular diameter measured by interferometry, {star.diameter.ldMas.toFixed(3)} ±{" "}
                {star.diameter.errMas.toFixed(3)} mas ({star.diameter.band} band, {star.diameter.bibcode}, JMMC JMDC),
                at its distance.
              </small>
            </>
          ) : r !== null && star.radius ? (
            <>
              {SIG3.format(r / R_SUN_KM)} R☉ ({KM.format(r)} km)
              <small className={styles.note}>
                As published, {star.radius.rsun} ± {star.radius.errRsun} R☉ ({star.radius.bibcode}); no diameter has
                been measured by interferometry.
              </small>
            </>
          ) : (
            <>
              {star.exoHost ? "Not given here" : "Unknown here: no measured diameter in the JMMC catalogue"}
              <small className={styles.note}>The marker shows where it is; no sphere is drawn.</small>
            </>
          )}
        </dd>
        {star.teff && (
          <>
            <dt>Effective temperature</dt>
            <dd>
              {WHOLE.format(star.teff.k)} K
              <small className={styles.note}>
                {star.exoHost
                  ? "From the NASA Exoplanet Archive."
                  : `The median of ${star.teff.n} published value${star.teff.n === 1 ? "" : "s"} since 2000 (SIMBAD); it sets the colour the star is drawn in.`}
              </small>
            </dd>
          </>
        )}
        {l !== null && (
          <>
            <dt>Luminosity</dt>
            <dd>
              {SIG3.format(l)} L☉
              <small className={styles.note}>From the radius and temperature (Stefan–Boltzmann law).</small>
            </dd>
          </>
        )}
      </dl>
      {planets && (
        <>
          <h4 id="star-planets-heading" className={styles.section}>
            Planets ({planets.planets.length})
          </h4>
          <ul className={styles.list} aria-labelledby="star-planets-heading">
            {planets.planets.map((p) => (
              <li key={p.name}>
                <strong>{p.name}</strong>
                {": "}
                {[periodText(p.periodDays), sizeText(p), discoveryText(p)].filter((x) => x !== null).join(" · ")}
              </li>
            ))}
          </ul>
          <small className={styles.note}>
            NASA Exoplanet Archive (
            <a href={archiveUrl(planets.host)} target="_blank" rel="noopener noreferrer">
              {planets.host}
            </a>
            ), as of {EXOPLANETS_RETRIEVED}. Orbit periods; a size where a transit measured it, else the mass (at least
            that, from radial velocity).
          </small>
        </>
      )}
      {links.length > 0 && (
        <>
          <h4 id="star-sources-heading" className={styles.section}>
            Sources
          </h4>
          <ul className={styles.list} aria-label="Sources">
            {links.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
