import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CATALOG_BY_ID } from "../catalog";
import { viewStore } from "../store/view";
import { Visits } from "./Visits";

// T-210 (VN-INF-008): the panel's "Visited by" list.

afterEach(cleanup);

describe("Visited by", () => {
  it("Jupiter: each mission with what it did and when; choosing one selects it", () => {
    render(<Visits o={CATALOG_BY_ID.get(599)!} />);
    const list = screen.getByRole("list", { name: "Visited by" });
    expect(list.textContent).toContain("Pioneer 10 flew by, 1973-12-04: Jupiter flyby");
    expect(list.textContent).toContain("Juno orbited, 2016-07-05: Jupiter orbit insertion");
    expect(list.textContent).toContain("Galileo orbited, 1995-12-07: Probe enters Jupiter's atmosphere (and 1 more)");
    fireEvent.click(screen.getByRole("button", { name: "Juno" }));
    expect(viewStore.getState().selection).toBe(-61);
  });

  it("Mars lists its landers", () => {
    render(<Visits o={CATALOG_BY_ID.get(499)!} />);
    expect(screen.getByRole("list", { name: "Visited by" }).textContent).toContain("Curiosity landed, 2012-08-06");
  });

  it("nothing for a body no catalogue mission visited", () => {
    const { container } = render(<Visits o={CATALOG_BY_ID.get(20136199)!} />);
    expect(container.textContent).toBe("");
  });
});
