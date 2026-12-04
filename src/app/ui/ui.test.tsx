import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Disclosure } from "./Disclosure";
import { Panel } from "./Panel";
import { Popover } from "./Popover";
import { Readouts } from "./Readouts";
import { Section } from "./Section";
import { Tabs } from "./Tabs";

// T-159 (VN-UI-001, VN-ACC-001, VN-ACC-002): the shared interface pieces the layout slices (T-151..T-155) build on.

afterEach(() => cleanup());

const key = (key: string) =>
  act(() => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key });
  });

describe("Panel", () => {
  it("VN-UI-001: a labelled region with a title and a close button", () => {
    const onClose = vi.fn();
    render(
      <Panel title="Inspector" onClose={onClose}>
        <p>body</p>
      </Panel>,
    );
    const region = screen.getByRole("region", { name: "Inspector" });
    expect(region.querySelector("h2")?.textContent).toBe("Inspector");
    fireEvent.click(screen.getByRole("button", { name: "Close Inspector" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("VN-UI-001: without onClose there is no close button", () => {
    render(<Panel title="Views">x</Panel>);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Section", () => {
  it("VN-ACC-002: a section named by its heading", () => {
    render(<Section title="Trails">x</Section>);
    const s = screen.getByRole("region", { name: "Trails" });
    expect(s.querySelector("h2")?.textContent).toBe("Trails");
  });
});

describe("Disclosure", () => {
  it("VN-ACC-001: a button with aria-expanded and a count toggles its content", () => {
    const onToggle = vi.fn();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <Disclosure
          title="Moons"
          count={42}
          open={open}
          onToggle={(o) => {
            onToggle(o);
            setOpen(o);
          }}
        >
          <p>Io</p>
        </Disclosure>
      );
    }
    render(<Host />);
    const button = screen.getByRole("button", { name: /Moons/ });
    expect(button.textContent).toContain("42");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Io")).toBeNull();
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Io")).toBeTruthy();
    expect(button.getAttribute("aria-controls")).toBe(screen.getByText("Io").parentElement?.id);
  });

  it("VN-ACC-001: uncontrolled, it starts at defaultOpen", () => {
    render(
      <Disclosure title="Planets" defaultOpen>
        <p>Mars</p>
      </Disclosure>,
    );
    expect(screen.getByText("Mars")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Planets/ }));
    expect(screen.queryByText("Mars")).toBeNull();
  });
});

describe("Popover", () => {
  it("VN-ACC-001: opens a labelled dialog, focuses inside it, and Escape closes it back to its button", () => {
    render(
      <Popover label="Layers" button="Layers">
        <label>
          <input type="checkbox" /> Orbits
        </label>
      </Popover>,
    );
    const button = screen.getByRole("button", { name: "Layers" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Layers" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(dialog.contains(document.activeElement)).toBe(true);
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => {
      document.activeElement!.dispatchEvent(escape);
    });
    expect(escape.defaultPrevented).toBe(true); // the camera keeps its follow
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("VN-ACC-001: a pointer press outside closes it", () => {
    render(
      <>
        <p data-testid="outside">out</p>
        <Popover label="Layers" button="Layers">
          <button type="button">inside</button>
        </Popover>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Layers" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "inside" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.pointerDown(screen.getByTestId("outside"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Tabs", () => {
  const tabs = [
    { id: "info", label: "Info", panel: <p>info body</p> },
    { id: "dsn", label: "DSN", panel: <p>dsn body</p> },
    { id: "hazard", label: "Hazard", panel: <p>hazard body</p> },
  ];

  it("VN-ACC-001: a tablist with one tab stop; arrows, Home and End move and select", () => {
    render(<Tabs label="Inspector" tabs={tabs} />);
    expect(screen.getByRole("tablist", { name: "Inspector" })).toBeTruthy();
    const [info, dsn, hazard] = screen.getAllByRole("tab");
    expect(info!.getAttribute("aria-selected")).toBe("true");
    expect(info!.tabIndex).toBe(0);
    expect(dsn!.tabIndex).toBe(-1);
    expect(screen.getByRole("tabpanel", { name: "Info" }).textContent).toBe("info body");
    info!.focus();
    key("ArrowRight");
    expect(document.activeElement).toBe(dsn);
    expect(screen.getByRole("tabpanel", { name: "DSN" }).textContent).toBe("dsn body");
    key("End");
    expect(document.activeElement).toBe(hazard);
    key("ArrowRight");
    expect(document.activeElement).toBe(info);
    key("ArrowLeft");
    expect(document.activeElement).toBe(hazard);
    key("Home");
    expect(document.activeElement).toBe(info);
    fireEvent.click(dsn!);
    expect(dsn!.getAttribute("aria-selected")).toBe("true");
  });

  it("VN-UI-001: a selected tab that goes away falls back to the first", () => {
    const { rerender } = render(<Tabs label="Inspector" tabs={tabs} />);
    fireEvent.click(screen.getAllByRole("tab")[2]!);
    rerender(<Tabs label="Inspector" tabs={tabs.slice(0, 2)} />);
    expect(screen.getByRole("tabpanel", { name: "Info" })).toBeTruthy();
  });
});

describe("Readouts", () => {
  it("VN-ACC-002: label and value pairs in a description list", () => {
    render(
      <Readouts
        rows={[
          ["Distance", "1.00 AU"],
          ["Speed", "29.8 km/s"],
        ]}
      />,
    );
    const terms = screen.getAllByRole("term").map((t) => t.textContent);
    const values = screen.getAllByRole("definition").map((d) => d.textContent);
    expect(terms).toEqual(["Distance", "Speed"]);
    expect(values).toEqual(["1.00 AU", "29.8 km/s"]);
  });
});
