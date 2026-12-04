import { isSafeUrl } from "../../core/catalog/schema";
import {
  isBlackHole,
  neighbourDistance,
  neighbourLuminosity,
  neighbourObjects,
  neighbourRadiusKm,
  type Neighbour,
} from "../../core/neighbours";
import styles from "./InfoPanel.module.css";

// T-144 (VN-EXT-032): the info panel's facts for a neighbour star (or Gaia BH1): spectral type and distance (SIMBAD),
// radius from the measured angular diameter (JMDC) and the parallax, effective temperature (median of SIMBAD's
// values since 2000), luminosity from the two, and the sources linked. In place of the solar-system read-outs.

const R_SUN_KM = 695_700;
const SIG3 = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3, minimumSignificantDigits: 3 });
const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const KM = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });

const SOURCES = new Map(neighbourObjects().map((o) => [o.id, o.sources]));

export function StarFacts({ star }: { star: Neighbour }) {
  const r = neighbourRadiusKm(star);
  const l = neighbourLuminosity(star);
  const links = (SOURCES.get(star.id) ?? []).filter((s) => isSafeUrl(s.url));
  return (
    <>
      <dl className={styles.readouts} aria-label="Star facts">
        <dt>Spectral type</dt>
        <dd>{star.spType}</dd>
        <dt>Distance from the Sun</dt>
        <dd>
          {neighbourDistance(star)}
          <small className={styles.note}>From its parallax, {star.plxMas} mas (SIMBAD).</small>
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
          ) : (
            <>
              Unknown here: no measured diameter in the JMMC catalogue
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
                The median of {star.teff.n} published value{star.teff.n === 1 ? "" : "s"} since 2000 (SIMBAD); it sets
                the colour the star is drawn in.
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
