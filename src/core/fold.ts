// Search folding, shared by the app's search (src/app/objects/search.ts) and the pipeline (tools/gp), which must not
// import app modules (they import data the Node tools cannot load). D-037. Pure.

/** Lower case, accents and punctuation removed, runs of other characters as one space. */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
