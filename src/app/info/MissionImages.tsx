import { useState } from "react";
import images from "../../../data/images.json";
import styles from "./InfoPanel.module.css";

// T-123 (VN-EXT-021): a few chosen images per spacecraft from the NASA Image and Video Library, shrunk at build time
// (tools/nasaimages, data/images.json, public/images), one at a time with its title, credit, date and NASA ID.

export interface ShownImage {
  nasaId: string;
  title: string;
  credit: string;
  date: string;
  file: string;
  width: number;
  height: number;
}

const CRAFT = images.craft as Record<string, ShownImage[]>;

/** The images of a catalogue object, in the order shown (empty when none ship). */
export function missionImages(id: number): ShownImage[] {
  return CRAFT[String(id)] ?? [];
}

/** "NASA/JPL-Caltech · 1977-09-05 · NASA ID PIA21746". */
export function creditText(i: ShownImage): string {
  return `${i.credit} · ${i.date} · NASA ID ${i.nasaId}`;
}

export function MissionImages({ craft }: { craft: number }) {
  const list = missionImages(craft);
  const [k, setK] = useState(0);
  const i = list[Math.min(k, list.length - 1)];
  if (!i) return null;
  const n = list.length;
  return (
    <figure className={styles.epic} data-images={craft} data-image={i.nasaId}>
      <img src={`images/${i.file}`} width={i.width} height={i.height} alt={i.title} loading="lazy" />
      <figcaption className={styles.note}>
        <span className={styles.imageTitle}>{i.title}</span>
        <br />
        {creditText(i)}. From the NASA Image and Video Library.
      </figcaption>
      {n > 1 && (
        <div className={styles.imageNav}>
          <button type="button" aria-label="Previous image" onClick={() => setK((k + n - 1) % n)}>
            ‹
          </button>
          <span aria-live="polite">
            {(k % n) + 1} of {n}
          </span>
          <button type="button" aria-label="Next image" onClick={() => setK((k + 1) % n)}>
            ›
          </button>
        </div>
      )}
    </figure>
  );
}
