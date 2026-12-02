import { describe, expect, it } from "vitest";
import { parseGuide } from "./guide";

describe("parseGuide (T-082)", () => {
  it("VN-DOC-004: reads headings, paragraphs and lists, joining wrapped lines", () => {
    const g = parseGuide("# Title\n\nIntro line one\nline two.\n\n## Part\n\n- first\n- second\n  continued\n\nEnd.\n");
    expect(g.title).toBe("Title");
    expect(g.blocks).toEqual([
      { kind: "p", text: [{ kind: "text", text: "Intro line one line two." }] },
      { kind: "h", text: "Part" },
      {
        kind: "ul",
        items: [[{ kind: "text", text: "first" }], [{ kind: "text", text: "second continued" }]],
      },
      { kind: "p", text: [{ kind: "text", text: "End." }] },
    ]);
  });

  it("VN-DOC-004: inline bold, keys in backticks and links; relative links go to the repository's docs", () => {
    const g = parseGuide(
      "# T\n\nPress `?` for **all** keys; see [sources](DATA_SOURCES.md) or [x](https://a.org/b).\n",
    );
    expect(g.blocks[0]).toEqual({
      kind: "p",
      text: [
        { kind: "text", text: "Press " },
        { kind: "key", text: "?" },
        { kind: "text", text: " for " },
        { kind: "bold", text: "all" },
        { kind: "text", text: " keys; see " },
        {
          kind: "link",
          text: "sources",
          href: "https://github.com/YankeesSam/vastness/blob/main/docs/DATA_SOURCES.md",
        },
        { kind: "text", text: " or " },
        { kind: "link", text: "x", href: "https://a.org/b" },
        { kind: "text", text: "." },
      ],
    });
  });

  it("VN-DOC-004: anything else (no HTML) stays plain text", () => {
    const g = parseGuide("# T\n\n<b>x</b> and *y*\n");
    expect(g.blocks[0]).toEqual({ kind: "p", text: [{ kind: "text", text: "<b>x</b> and *y*" }] });
  });
});
