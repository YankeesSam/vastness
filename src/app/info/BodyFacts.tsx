import { Fragment } from "react";
import facts from "../../../data/bodyfacts.json";
import { FACT_LABEL, formatFact, type BodyFactsFile, type Fact } from "../../core/bodyfacts";
import styles from "./InfoPanel.module.css";

// T-209 (VN-INF-007): a natural body's physical facts (data/bodyfacts.json, tools/bodyfacts), each source named with
// the date it was read; values computed from the source's GM and radius are marked.

const FILE = facts as unknown as BodyFactsFile;

export function bodyFacts(id: number): Fact[] {
  return FILE.bodies[String(id)] ?? [];
}

export function BodyFacts({ id, name }: { id: number; name: string }) {
  const list = bodyFacts(id);
  if (list.length === 0) return null;
  const used = [...new Set(list.map((f) => f.src))].map((k) => FILE.sources[k]).filter((s) => s !== undefined);
  const derived = list.some((f) => f.derived);
  return (
    <section className={styles.mission} aria-labelledby="facts-heading" data-facts={id}>
      <h4 id="facts-heading" className={styles.section}>
        Facts
      </h4>
      <dl className={styles.readouts} aria-label={`Facts about ${name}`}>
        {list.map((f) => (
          <Fragment key={f.k}>
            <dt>{FACT_LABEL[f.k]}</dt>
            <dd data-fact={f.k}>
              {formatFact(f)}
              {f.derived && " *"}
            </dd>
          </Fragment>
        ))}
      </dl>
      <p className={styles.note}>
        {derived && "* computed from the measured GM and radius. "}
        From{" "}
        {used.map((s, i) => (
          <span key={s.url}>
            {i > 0 && (i === used.length - 1 ? " and " : ", ")}
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {s.title}
            </a>
          </span>
        ))}
        , read {FILE.retrieved}.
      </p>
    </section>
  );
}
