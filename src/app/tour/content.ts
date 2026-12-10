// T-060 (VN-SCL-006): the tour's words live in docs/content/tour.md, where they can be reviewed and edited as prose.
// `## id` opens a step, its `### title` line is the title, and the paragraph lines after it are joined into the
// text. Text before the first `##` is notes for editors and is not shown.

export interface TourText {
  title: string;
  body: string;
}

export function parseTourText(md: string): Map<string, TourText> {
  const out = new Map<string, TourText>();
  let id: string | null = null;
  let title = "";
  let lines: string[] = [];
  const flush = () => {
    if (id === null) return;
    if (out.has(id)) throw new Error(`tour.md: step ${id} appears twice`);
    out.set(id, { title, body: lines.join(" ").replace(/\s+/g, " ").trim() });
  };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("## ")) {
      flush();
      id = line.slice(3).trim();
      title = "";
      lines = [];
    } else if (id !== null && line.startsWith("### ")) title = line.slice(4).trim();
    else if (id !== null && line !== "") lines.push(line);
  }
  flush();
  return out;
}

/** Replaces each `{name}` with its value; a name without a value, or a stray brace, is an error. */
export function fillText(text: string, values: Readonly<Record<string, string>>): string {
  const filled = text.replace(/\{([a-z0-9_]+)\}/g, (_, name: string) => {
    const v = values[name];
    if (v === undefined) throw new Error(`tour.md: no value for {${name}}`);
    return v;
  });
  if (/[{}]/.test(filled)) throw new Error(`tour.md: stray brace in "${text}"`);
  return filled;
}
