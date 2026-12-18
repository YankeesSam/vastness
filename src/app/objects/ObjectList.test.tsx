import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATALOG, CATALOG_BY_ID } from "../catalog";
import { EXO_HOSTS } from "../../core/exoplanets";
import { ObjectList, ObjectSearch } from "./ObjectList";
import { byParent, byState, firstMatch, fold, matchRank, searchObjects, searchResults, type Group } from "./search";

const ORDER = [10, 199, 299, 399, 301, 499, 599, 699, 799, 899];

function Harness({ onChoose, onOpen }: { onChoose(id: number): void; onOpen?(g: Group[]): void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Group[]>(["Sun and planets"]);
  return (
    <>
      <ObjectSearch objects={CATALOG.objects} order={ORDER} query={q} onQuery={setQ} onChoose={onChoose} />
      <ObjectList
        objects={CATALOG.objects}
        order={ORDER}
        query={q}
        selection={null}
        onChoose={onChoose}
        all={CATALOG_BY_ID}
        openGroups={open}
        onOpenGroups={(g) => {
          setOpen(g);
          onOpen?.(g);
        }}
      />
    </>
  );
}

afterEach(cleanup);

describe("object search", () => {
  it("VN-CAT-003: names fold case, accents and punctuation", () => {
    expect(fold("  OSIRIS–APEX ")).toBe("osiris apex");
    expect(fold("Jüpiter")).toBe("jupiter");
  });

  it("VN-CAT-003: a name start ranks above a word start, above a substring; aliases count", () => {
    const jwst = CATALOG.objects.find((o) => o.id === -170)!;
    expect(matchRank(jwst, "james")).toBe(0);
    expect(matchRank(jwst, "webb")).toBe(0); // alias "Webb"
    expect(matchRank(jwst, "space tel")).toBe(1);
    expect(matchRank(jwst, "ebb")).toBe(2);
    expect(matchRank(jwst, "mars")).toBe(-1);
    expect(firstMatch(CATALOG.objects, "voy", ORDER)?.name).toBe("Voyager 1");
    expect(firstMatch(CATALOG.objects, "luna", ORDER)?.name).toBe("Moon");
    expect(firstMatch(CATALOG.objects, "lunar", ORDER)?.name).toBe("LRO");
    expect(firstMatch(CATALOG.objects, "zzz", ORDER)).toBeNull();
    // T-244: a name that is the query wins over a better-placed group ("Apollo 11" the site, not its S-IVB)
    expect(firstMatch(CATALOG.objects, "apollo 11", ORDER)?.type).toBe("landing");
    expect(firstMatch(CATALOG.objects, "apollo 11 s", ORDER)?.name).toBe("Apollo 11 S-IVB");
    expect(searchResults(CATALOG.objects, "apollo 11", ORDER)[0]!.object.type).toBe("landing");
  });

  it("VN-CAT-003: groups in order, bodies from the Sun outwards, spacecraft by name", () => {
    const g = searchObjects(CATALOG.objects, "", ORDER);
    expect(g.map((x) => x.group)).toEqual([
      "Sun and planets",
      "Dwarf planets",
      "Asteroids",
      "Moons",
      "Comets",
      "Spacecraft",
      "Spent hardware",
      "Earth satellites",
      "Neighbour stars",
      "Exoplanet hosts",
      "Landing sites",
    ]);
    expect(g[0]!.objects.map((o) => o.id)).toEqual([10, 199, 299, 399, 499, 599, 699, 799, 899]);
    const craft = g[5]!.objects.map((o) => o.name);
    expect(craft).toEqual([...craft].sort((a, b) => a.localeCompare(b)));
    expect(searchObjects(CATALOG.objects, "ju", ORDER).map((x) => [x.group, x.objects.map((o) => o.name)])).toEqual([
      ["Sun and planets", ["Jupiter"]],
      ["Spacecraft", ["JUICE", "Juno"]],
    ]);
  });

  it("VN-EXT-032: the neighbour stars are found by name or SIMBAD identifier, nearest first", () => {
    const g = searchObjects(CATALOG.objects, "", ORDER).find((x) => x.group === "Neighbour stars")!;
    expect(g.objects[0]!.name).toBe("Proxima Centauri");
    expect(g.objects.map((o) => o.name)).toContain("Gaia BH1");
    expect(firstMatch(CATALOG.objects, "proxima", ORDER)?.name).toBe("Proxima Centauri");
    expect(firstMatch(CATALOG.objects, "alf cma", ORDER)?.name).toBe("Sirius");
  });

  it("VN-EXT-014: the star field's exoplanet hosts are a group of their own, found by name, HD or HR number", () => {
    const g = searchObjects(CATALOG.objects, "", ORDER).find((x) => x.group === "Exoplanet hosts")!;
    expect(g.objects.length).toBeGreaterThan(100);
    expect(firstMatch(CATALOG.objects, "51 peg", ORDER)?.name).toBe("51 Peg");
    expect(firstMatch(CATALOG.objects, "HD 217014", ORDER)?.name).toBe("51 Peg");
    expect(firstMatch(CATALOG.objects, "HR 8729", ORDER)?.name).toBe("51 Peg");
  });
});

describe("ObjectList", () => {
  it("VN-CAT-003: type-ahead filters the grouped list as you type", () => {
    render(<Harness onChoose={() => {}} />);
    const box = screen.getByRole("combobox", { name: "Search objects" });
    fireEvent.change(box, { target: { value: "voy" } }); // "vo" also finds MAVEN by its alias (T-238)
    expect(screen.queryByRole("region", { name: "Sun and planets" })).toBeNull();
    const craft = screen.getByRole("region", { name: "Spacecraft" });
    expect(
      within(craft)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Voyager 1", "Voyager 2"]);
    fireEvent.change(box, { target: { value: "nothing like it" } });
    expect(screen.getAllByText(/No object matches/).length).toBeGreaterThan(0);
  });

  it("VN-CAT-003: Enter selects the best match and flies to it; Escape clears the query", () => {
    const onChoose = vi.fn();
    render(<Harness onChoose={onChoose} />);
    const box = screen.getByRole("combobox", { name: "Search objects" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "parker" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChoose).toHaveBeenCalledWith(-96);
    fireEvent.change(box, { target: { value: "sat" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChoose).toHaveBeenLastCalledWith(699);
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /^Spacecraft \d+$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Europa Clipper" }));
    expect(onChoose).toHaveBeenLastCalledWith(-159);
  });

  it("T-153 VN-CAT-003: groups are disclosures with counts; Sun and planets open, the rest closed until opened", () => {
    const onOpen = vi.fn();
    render(<Harness onChoose={() => {}} onOpen={onOpen} />);
    const planets = screen.getByRole("button", { name: /^Sun and planets \d+$/ });
    expect(planets.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: "Sun and planets" })).toBeTruthy();
    const moons = screen.getByRole("button", { name: /^Moons \d+$/ });
    expect(moons.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: "Moons" })).toBeNull();
    const nMoons = CATALOG.objects.filter((o) => o.type === "moon").length;
    expect(moons.textContent).toContain(String(nMoons));
    fireEvent.click(moons);
    expect(onOpen).toHaveBeenLastCalledWith(["Sun and planets", "Moons"]);
    // moons under their planet
    const region = screen.getByRole("region", { name: "Moons" });
    const heads = within(region)
      .getAllByRole("heading")
      .map((h) => h.textContent);
    expect(heads.slice(0, 3)).toEqual(["Earth", "Mars", "Jupiter"]);
    // a query shows every matching group open
    fireEvent.change(screen.getByRole("combobox", { name: "Search objects" }), { target: { value: "voy" } });
    expect(screen.getByRole("region", { name: "Spacecraft" })).toBeTruthy();
  });

  it("T-153 VN-CAT-003: landing sites under their body; exoplanet hosts nearest first", () => {
    const sites = searchObjects(CATALOG.objects, "", ORDER).find((g) => g.group === "Landing sites")!.objects;
    const subs = byParent(sites, CATALOG_BY_ID, [10, 199, 299, 399, 301, 499]);
    expect(subs.map((s) => s.name)).toContain("Moon");
    expect(subs.map((s) => s.name)).toContain("Mars");
    for (const s of subs) for (const o of s.objects) expect(o.parent).toBe(s.parent);
    const hosts = searchObjects(CATALOG.objects, "", ORDER).find((g) => g.group === "Exoplanet hosts")!.objects;
    const plx = new Map(EXO_HOSTS.map((h) => [h.id, h.plxMas]));
    const d = hosts.map((o) => 1000 / plx.get(o.id)!);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it("T-239 VN-CAT-009: spacecraft are listed under their mission state, operating first", () => {
    const craft = searchObjects(CATALOG.objects, "", ORDER).find((g) => g.group === "Spacecraft")!.objects;
    const subs = byState(craft);
    expect(subs.map((s) => s.name)).toEqual(["Operating", "Ended", "Unclear"]);
    const of = (name: string) => subs.find((s) => s.name === name)!.objects.map((o) => o.name);
    expect(of("Operating")).toEqual(expect.arrayContaining(["Solar Orbiter", "BepiColombo", "Mars Express"]));
    expect(of("Ended")).toEqual(expect.arrayContaining(["Artemis I Orion", "DART", "Dawn", "MESSENGER", "Ulysses"]));
    expect(of("Unclear")).toContain("MAVEN");
    for (const s of subs)
      expect(s.objects.map((o) => o.name)).toEqual(s.objects.map((o) => o.name).sort((a, b) => a.localeCompare(b)));
    expect(subs.flatMap((s) => s.objects).length).toBe(craft.length);
    render(<Harness onChoose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /^Spacecraft \d+$/ }));
    const region = screen.getByRole("region", { name: "Spacecraft" });
    expect(
      within(region)
        .getAllByRole("heading", { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(["Operating", "Ended", "Unclear"]);
  });

  it("T-153 VN-ACC-001, VN-ACC-002: the search is a combobox: Arrow keys move through the listbox, Enter picks", () => {
    const onChoose = vi.fn();
    render(<Harness onChoose={onChoose} />);
    const box = screen.getByRole("combobox", { name: "Search objects" });
    expect(box.getAttribute("aria-expanded")).toBe("false");
    fireEvent.change(box, { target: { value: "ju" } });
    expect(box.getAttribute("aria-expanded")).toBe("true");
    const list = screen.getByRole("listbox", { name: "Search results" });
    expect(
      within(list)
        .getAllByRole("option")
        .map((o) => o.firstChild?.textContent),
    ).toEqual(searchResults(CATALOG.objects, "ju", ORDER).map((r) => r.object.name));
    expect(screen.getByRole("status").textContent).toBe("3 matches");
    expect(box.getAttribute("aria-activedescendant")).toBeNull();
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    const active = document.getElementById(box.getAttribute("aria-activedescendant")!)!;
    expect(active.getAttribute("aria-selected")).toBe("true");
    expect(active.firstChild?.textContent).toBe("JUICE");
    fireEvent.keyDown(box, { key: "ArrowUp" });
    fireEvent.keyDown(box, { key: "ArrowUp" }); // wraps to the last
    expect(document.getElementById(box.getAttribute("aria-activedescendant")!)!.firstChild?.textContent).toBe("Juno");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChoose).toHaveBeenLastCalledWith(-61);
    expect(box.getAttribute("aria-expanded")).toBe("false");
    // Escape closes an open listbox first, then clears the query
    fireEvent.change(box, { target: { value: "mars" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.getAttribute("aria-expanded")).toBe("false");
    expect((box as HTMLInputElement).value).toBe("mars");
    fireEvent.keyDown(box, { key: "Escape" });
    expect((box as HTMLInputElement).value).toBe("");
    // a click on an option chooses it
    fireEvent.change(box, { target: { value: "webb" } });
    fireEvent.click(screen.getByRole("option", { name: /James Webb/ }));
    expect(onChoose).toHaveBeenLastCalledWith(-170);
  });
});
