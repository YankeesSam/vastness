import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseUtc } from "../../core/time/scales";
import { addressFragment, applyFragment, currentFragment } from "../store/url-sync";
import { createViewStore } from "../store/view";
import { ChallengeMaker } from "./ChallengeMaker";
import { ChallengePanel } from "./ChallengePanel";

// T-274 (VN-WEB-008): making a challenge link and answering it.

afterEach(() => cleanup());

const LINK = "#v=1&q=When%20did%20it%20cross%3F&a=2012-08-25,30&o=-31";
const T = parseUtc("2026-01-01T00:00:00Z");

describe("challenge panel", () => {
  it("VN-WEB-008: asks the link's question and checks the view against its answer", () => {
    const store = createViewStore({ t: T });
    applyFragment(LINK, store);
    render(<ChallengePanel store={store} />);
    expect(screen.getByText("When did it cross?")).toBeTruthy();
    const check = () => fireEvent.click(screen.getByRole("button", { name: "Check" }));
    const said = () => screen.getByRole("status").textContent;
    check();
    expect(said()).toBe("Not yet: no object is selected, and it is not 2026-01-01.");
    act(() => {
      store.getState().select(-32);
      store.getState().setTime(parseUtc("2012-09-01T00:00:00Z"));
    });
    check();
    expect(said()).toBe("Not yet: it is not Voyager 2.");
    act(() => store.getState().select(-31));
    check();
    expect(said()).toBe("Correct! The answer: Voyager 1, 2012-08-25.");
  });

  it("VN-WEB-008: the address keeps the question until it is closed; Share leaves it out; another link replaces it", () => {
    const store = createViewStore({ t: T });
    applyFragment(LINK, store);
    render(<ChallengePanel store={store} />);
    expect(addressFragment(store)).toBe(`${currentFragment(store)}&${LINK.slice(5)}`);
    expect(currentFragment(store)).not.toContain("q=");
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(screen.queryByText("When did it cross?")).toBeNull();
    expect(addressFragment(store)).toBe(currentFragment(store));
    applyFragment(LINK, store);
    applyFragment("#v=1&s=399", store);
    expect(store.getState().challenge).toBeNull();
  });
});

describe("challenge maker", () => {
  it("VN-WEB-008: the view becomes the answer, and the link leaves the view itself out", async () => {
    const store = createViewStore({ t: parseUtc("2012-08-25T06:00:00Z") });
    store.getState().select(-31);
    const copy = vi.fn((_: string) => Promise.resolve());
    render(<ChallengeMaker onClose={() => {}} store={store} copy={copy} href={() => "https://e.org/v/?still=1"} />);
    const button = screen.getByRole("button", { name: "Copy challenge link" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true); // no question yet
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: "When did it cross?" } });
    fireEvent.click(screen.getByLabelText("The selected object, Voyager 1"));
    fireEvent.change(screen.getByLabelText("Days either side that count"), { target: { value: "-1" } });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Days either side that count"), { target: { value: "30" } });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(copy.mock.calls).toEqual([[`https://e.org/v/${LINK}`]]);
    expect(screen.getByRole("status").textContent).toBe("Link copied");
  });

  it("VN-WEB-008: with nothing selected only the date can be asked, and without a clipboard the link is shown", async () => {
    const store = createViewStore({ t: T });
    render(
      <ChallengeMaker
        onClose={() => {}}
        store={store}
        copy={() => Promise.reject(new Error("denied"))}
        href={() => "https://e.org/"}
      />,
    );
    expect((screen.getByLabelText(/^The selected object/) as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: "When?" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy challenge link" }));
    });
    const field = screen.getByRole("textbox", { name: "Challenge link" }) as HTMLInputElement;
    expect(field.value).toBe("https://e.org/#v=1&q=When%3F&a=2026-01-01,30");
  });
});
