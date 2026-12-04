import raw from "../../data/catalog.json";
import { byId, validateCatalog, type Catalog, type CatalogObject } from "../core/catalog/schema";
import { neighbourObjects } from "../core/neighbours";
import { exoHostObjects } from "../core/exoplanets";

// VN-CAT-001: the catalog, bundled with the app and checked once at start-up. T-144 (VN-EXT-032): the named
// neighbour stars and Gaia BH1 follow, built from data/neighbours.json; T-108 (VN-EXT-014): then the exoplanet hosts
// of the star field, from data/exoplanets.json.

export const CATALOG: Catalog = {
  objects: [...validateCatalog(raw).objects, ...neighbourObjects(), ...exoHostObjects()],
};
export const CATALOG_BY_ID: ReadonlyMap<number, CatalogObject> = byId(CATALOG);

/** Launch instant as TDB seconds (0h UTC of the launch date), or null. */
export function launchTdb(o: CatalogObject | undefined, parse: (iso: string) => number): number | null {
  return o?.launch ? parse(o.launch) : null;
}
