import { describe, expect, it } from "vitest";
import { parseUtc } from "../time/scales";
import { checkChallenge, decodeChallenge, encodeChallenge, MAX_QUESTION, type Challenge } from "./challenge";

// T-274 (VN-WEB-008). The day Voyager 1 crossed the heliopause: 2012-08-25 (NASA/JPL; Stone et al. 2013).

const known = (id: number) => id === -31 || id === 399;
const VOYAGER: Challenge = {
  question: "Find the day Voyager 1 crossed the heliopause",
  date: "2012-08-25",
  days: 30,
};
const at = (iso: string, selection: number | null = null) => ({ t: parseUtc(iso), selection });

describe("challenges", () => {
  it("VN-WEB-008: Voyager 1 at the heliopause, right within 30 days of 2012-08-25 and wrong outside", () => {
    const ok = (iso: string) => checkChallenge(VOYAGER, at(iso)).ok;
    expect(ok("2012-08-25T12:00:00Z")).toBe(true);
    expect(ok("2012-07-26T00:00:00Z")).toBe(true); // 30 days before, its first second
    expect(ok("2012-07-25T23:59:59Z")).toBe(false);
    expect(ok("2012-09-24T23:59:59Z")).toBe(true); // 30 days after, its last second
    expect(ok("2012-09-25T00:00:00Z")).toBe(false);
    expect(checkChallenge(VOYAGER, at("2026-01-01T00:00:00Z"))).toEqual({ ok: false, date: false });
  });

  it("VN-WEB-008: an answer may be the selected object, alone or with the date", () => {
    const craft: Challenge = { question: "Which?", object: -31 };
    expect(checkChallenge(craft, at("2026-01-01T00:00:00Z", -31))).toEqual({ ok: true, object: true });
    expect(checkChallenge(craft, at("2026-01-01T00:00:00Z"))).toEqual({ ok: false, object: false });
    const both = { ...VOYAGER, object: -31 };
    expect(checkChallenge(both, at("2012-08-25T00:00:00Z", 399))).toEqual({ ok: false, date: true, object: false });
    expect(checkChallenge(both, at("2012-08-25T00:00:00Z", -31)).ok).toBe(true);
  });

  it("VN-WEB-008: question and answer test go through the link", () => {
    expect(encodeChallenge(VOYAGER)).toBe(
      "q=Find%20the%20day%20Voyager%201%20crossed%20the%20heliopause&a=2012-08-25,30",
    );
    for (const c of [
      VOYAGER,
      { question: "Où? (50% & more) = it's #1! 旅行者 🚀", object: -31 },
      { question: "旅".repeat(MAX_QUESTION), date: "1977-09-05", days: 0, object: 399 },
    ]) {
      expect(encodeChallenge(c)).not.toMatch(/[\s#()'!]/); // chat apps cut a link at these
      expect(decodeChallenge(`#v=1&t=2026-01-01T00:00:00Z&${encodeChallenge(c)}`, known)).toEqual(c);
    }
  });

  it("VN-WEB-008: a link without a question or with a damaged answer test poses nothing", () => {
    for (const s of [
      "",
      "v=1&t=2026-01-01T00:00:00Z",
      "q=Hm&a=2012-08-25,30", // no version
      "v=1&q=Hm",
      "v=1&q=%20&a=2012-08-25,30",
      "v=1&a=2012-08-25,30",
      "v=1&q=Hm&a=2012-02-30,30",
      "v=1&q=Hm&a=2012-08-25",
      "v=1&q=Hm&a=2012-08-25,-1",
      "v=1&q=Hm&a=2012-08-25,99999",
      "v=1&q=Hm&a=9999-01-01,3",
      "v=1&q=Hm&o=12345",
      "v=1&q=Hm&a=2012-08-25,30&o=12345", // half a test would pass wrong answers
      "v=1&q=%E0%A4%A&o=399",
    ])
      expect(decodeChallenge(s, known), s).toBeNull();
  });

  it("VN-WEB-008: the question is plain text: control and direction-override characters go, and it is cut to length", () => {
    const q = `a%00b%0A%E2%80%AEc${"x".repeat(500)}`; // NUL, newline, right-to-left override
    const c = decodeChallenge(`v=1&q=${q}&o=399`, known)!;
    expect(c.question.startsWith("a b c")).toBe(true);
    expect(c.question).toHaveLength(MAX_QUESTION);
  });
});
