import { useEffect, useId, useState } from "react";
import { BODIES } from "../../core/constants";
import { LANDINGS } from "../../core/landings";
import type { Observer } from "../../core/sky/localsky";
import { CATALOG_BY_ID } from "../catalog";
import styles from "./GroundView.module.css";

// T-249, T-250 (VN-SCN-016, VN-SCN-025): where the ground view stands: a body, then a place on it chosen from a list
// (a few cities on Earth, the landing sites elsewhere) or typed as latitude and east longitude. Nothing is sent or
// stored: the place lives in the ground view's state for this tab only (VN-GEN-008).

/** Bodies one can stand on in the ground view (each has a rotation model and a radius). */
export const GROUND_BODIES: readonly number[] = [399, 301, 199, 299, 499, 606, 999];

interface Preset {
  name: string;
  body: number;
  lat: number;
  lon: number;
}

/** Cities on Earth (rounded public coordinates), then every landing site on a ground body. */
export const PLACES: readonly Preset[] = [
  { name: "New York", body: 399, lat: 40.7128, lon: -74.006 },
  { name: "London", body: 399, lat: 51.5074, lon: -0.1278 },
  { name: "Quito", body: 399, lat: -0.1807, lon: -78.4678 },
  { name: "Nairobi", body: 399, lat: -1.2921, lon: 36.8219 },
  { name: "Tokyo", body: 399, lat: 35.6762, lon: 139.6503 },
  { name: "Sydney", body: 399, lat: -33.8688, lon: 151.2093 },
  { name: "Reykjavík", body: 399, lat: 64.1466, lon: -21.9426 },
  ...LANDINGS.filter((s) => GROUND_BODIES.includes(s.body)).map((s) => ({
    name: s.name,
    body: s.body,
    lat: s.lat,
    lon: s.lon,
  })),
];

export const bodyName = (id: number): string =>
  CATALOG_BY_ID.get(id)?.name ?? (BODIES as Record<number, { name: string } | undefined>)[id]?.name ?? String(id);

const same = (a: Observer, p: Preset): boolean =>
  a.body === p.body && Math.abs(a.lat - p.lat) < 1e-6 && Math.abs(a.lon - p.lon) < 1e-6;

/** "New York", "Apollo 11 on the Moon", or "40.71° N, 74.01° W on Earth". */
export function placeName(o: Observer): string {
  const p = PLACES.find((x) => same(o, x));
  const on = o.body === 399 ? "" : ` on ${o.body === 301 ? "the Moon" : bodyName(o.body)}`;
  if (p) return `${p.name}${on}`;
  const ll = `${Math.abs(o.lat).toFixed(2)}° ${o.lat < 0 ? "S" : "N"}, ${Math.abs(o.lon).toFixed(2)}° ${o.lon < 0 ? "W" : "E"}`;
  return `${ll} on ${o.body === 301 ? "the Moon" : bodyName(o.body)}`;
}

export function PlacePicker({ observer, onChange }: { observer: Observer; onChange(o: Observer): void }) {
  const id = useId();
  const [lat, setLat] = useState(String(observer.lat));
  const [lon, setLon] = useState(String(observer.lon));
  useEffect(() => {
    setLat(String(observer.lat));
    setLon(String(observer.lon));
  }, [observer]);
  const preset = PLACES.findIndex((p) => same(observer, p));
  const apply = () => {
    const a = Number(lat);
    const b = Number(lon);
    if (lat.trim() === "" || lon.trim() === "" || !(Math.abs(a) <= 90) || !(Math.abs(b) <= 180)) return;
    onChange({ body: observer.body, lat: a, lon: b });
  };
  return (
    <span className={styles.group} role="group" aria-label="Place">
      <label htmlFor={`${id}-body`}>Stand on</label>
      <select
        id={`${id}-body`}
        value={String(observer.body)}
        onChange={(e) => {
          const body = Number(e.target.value);
          const first = PLACES.find((p) => p.body === body);
          onChange(first ? { body, lat: first.lat, lon: first.lon } : { body, lat: 0, lon: 0 });
        }}
      >
        {GROUND_BODIES.map((b) => (
          <option key={b} value={String(b)}>
            {b === 301 ? "the Moon" : bodyName(b)}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-place`}>at</label>
      <select
        id={`${id}-place`}
        value={preset >= 0 ? String(preset) : ""}
        onChange={(e) => {
          const p = PLACES[Number(e.target.value)];
          if (p) onChange({ body: p.body, lat: p.lat, lon: p.lon });
        }}
      >
        <option value="">Chosen place</option>
        {PLACES.map((p, i) =>
          p.body === observer.body ? (
            <option key={`${p.name}-${i}`} value={String(i)}>
              {p.name}
            </option>
          ) : null,
        )}
      </select>
      <form
        className={styles.coords}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label>
          Latitude{" "}
          <input
            type="number"
            inputMode="decimal"
            min={-90}
            max={90}
            step="any"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            onBlur={apply}
          />
        </label>
        <label>
          East longitude{" "}
          <input
            type="number"
            inputMode="decimal"
            min={-180}
            max={180}
            step="any"
            value={lon}
            onChange={(e) => setLon(e.target.value)}
            onBlur={apply}
          />
        </label>
        <button type="submit">Go</button>
      </form>
    </span>
  );
}
