// VN-DOC-004: the user guide is docs/USER_GUIDE.md, shown in the app from the same file. This reads the small
// Markdown subset the guide uses (a # title, ## headings, paragraphs, "- " lists; inline **bold**, `keys` and
// [links](url)) into blocks that React renders as elements; nothing is ever inserted as HTML.

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "key"; text: string }
  | { kind: "link"; text: string; href: string };

export type Block = { kind: "h"; text: string } | { kind: "p"; text: Inline[] } | { kind: "ul"; items: Inline[][] };

export interface Guide {
  title: string;
  blocks: Block[];
}

/** Where a relative link in docs/ points once the guide is shown outside the repository. */
const DOCS_BASE = "https://github.com/YankeesSam/vastness/blob/main/docs/";

const INLINE = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > at) out.push({ kind: "text", text: s.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "key", text: m[2] });
    else {
      const href = /^https?:\/\//.test(m[4]!) ? m[4]! : DOCS_BASE + m[4]!;
      out.push({ kind: "link", text: m[3]!, href });
    }
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ kind: "text", text: s.slice(at) });
  return out;
}

export function parseGuide(md: string): Guide {
  let title = "";
  const blocks: Block[] = [];
  let para: string[] = [];
  let items: string[][] = [];
  const flush = (): void => {
    if (para.length > 0) blocks.push({ kind: "p", text: parseInline(para.join(" ")) });
    if (items.length > 0) blocks.push({ kind: "ul", items: items.map((i) => parseInline(i.join(" "))) });
    para = [];
    items = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    if (line.trim() === "") flush();
    else if (line.startsWith("# ")) {
      flush();
      title = line.slice(2).trim();
    } else if (line.startsWith("## ")) {
      flush();
      blocks.push({ kind: "h", text: line.slice(3).trim() });
    } else if (line.startsWith("- ")) {
      if (para.length > 0) flush();
      items.push([line.slice(2).trim()]);
    } else if (items.length > 0 && /^\s/.test(line)) items[items.length - 1]!.push(line.trim());
    else {
      if (items.length > 0) flush();
      para.push(line.trim());
    }
  }
  flush();
  return { title, blocks };
}
