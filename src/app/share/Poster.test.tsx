import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AU_KM } from "../../core/constants";
import { parseUtc } from "../../core/time/scales";
import { Poster } from "./Poster";

// T-261 (VN-WEB-009): the strip dialog over fixed planet distances.

afterEach(() => cleanup());

const T = parseUtc("2026-01-01T00:00:00Z");
const AU: Record<number, number> = { 399: 1, 599: 5.2, 899: 30 };
const state = (id: number, _t: number, out: Float64Array) => {
  const au = AU[id];
  if (au === undefined) return false;
  out.set([au * AU_KM, 0, 0, 0, 0, 0]);
  return true;
};

describe("printable scale strip dialog", () => {
  it("VN-WEB-009: lists where each planet falls on the chosen paper and saves the SVG", async () => {
    const save = vi.fn();
    render(<Poster onClose={() => {}} state={state} t={T} save={save} />);
    const table = screen.getByRole("table", { name: "Planets along the strip" });
    // A4: 297 mm less two 12 mm margins; Neptune at 273 mm, Earth a thirtieth of that
    expect(table.textContent).toContain("273.0 mm");
    expect(table.textContent).toContain("9.1 mm");
    fireEvent.change(screen.getByLabelText("Paper length"), { target: { value: "420" } });
    expect(table.textContent).toContain("396.0 mm");

    fireEvent.click(screen.getByRole("button", { name: "Save SVG" }));
    expect(save).toHaveBeenCalledTimes(1);
    const [blob, name] = save.mock.calls[0]! as [Blob, string];
    expect(name).toBe("vastness-strip-2026-01-01-420mm.svg");
    expect(blob.type).toBe("image/svg+xml");
    const svg = await new Promise<string>((done) => {
      const r = new FileReader(); // jsdom's Blob has no text()
      r.onload = () => done(r.result as string);
      r.readAsText(blob);
    });
    expect(svg).toMatch(/ width="420mm" /);
    expect(svg).toContain("2026-01-01");
    expect(screen.getByRole("status").textContent).toBe("Saved vastness-strip-2026-01-01-420mm.svg");
  });

  it("VN-WEB-009: without Neptune there is nothing to save", () => {
    render(<Poster onClose={() => {}} state={() => false} t={T} save={vi.fn()} />);
    expect(screen.getByText("Neptune's position is not known on this day.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save SVG" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
