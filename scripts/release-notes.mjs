// Release notes for a tagged release (T-083, VN-EPH-008): the CHANGELOG.md section of the version, then the
// accuracy summary and the full `npm run ephem:check` table, which is also attached as ACCURACY.md.
//
//   node scripts/release-notes.mjs VERSION ACCURACY_MD > notes.md
//
// Exit 1 when CHANGELOG.md has no section for VERSION or any object in the table fails its tolerance.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The body of `## [X.Y.Z] ...` in a Keep a Changelog file, without the heading, trimmed. */
export function changelogSection(changelog, version) {
  const v = version.replace(/^v/, "");
  const lines = changelog.replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.startsWith(`## [${v}]`));
  if (start < 0) throw new Error(`CHANGELOG.md has no section for ${v}`);
  let end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  if (end < 0) end = lines.length;
  return lines
    .slice(start + 1, end)
    .join("\n")
    .trim();
}

/** Rows of the ephem:check Markdown table. */
function rows(table) {
  return table
    .split("\n")
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Object |"))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    )
    .map(([name, id, , max, , tol, result]) => ({ name, id, max: Number(max), tol: Number(tol), result }));
}

/** One sentence: how many objects, all pass, and the one closest to its tolerance. Throws on any failure. */
export function accuracySummary(table) {
  const all = rows(table);
  if (all.length === 0) throw new Error("the accuracy table has no rows");
  const failed = all.filter((r) => r.result !== "pass");
  if (failed.length) throw new Error(`accuracy check failed for ${failed.map((r) => r.name).join(", ")}`);
  const worst = all.reduce((a, b) => (b.max / b.tol > a.max / a.tol ? b : a));
  return (
    `All ${all.length} objects within tolerance against held-out Horizons samples; ` +
    `closest to its limit: ${worst.name}, ${worst.max.toFixed(3)} km of ${worst.tol} km.`
  );
}

export function releaseNotes({ changelog, version, accuracy }) {
  const table = accuracy.slice(accuracy.indexOf("| Object |")).trim();
  return [
    changelogSection(changelog, version),
    "",
    "## Accuracy",
    "",
    `${accuracySummary(table)} The same table is attached as \`ACCURACY.md\` (\`npm run ephem:check\`, VN-EPH-008).`,
    "",
    table,
    "",
    "## Files",
    "",
    `- \`vastness-${version}-web.zip\`: the static app; serve the folder over HTTP (for example \`python3 -m http.server\`), not from file://. Live at https://vastness.page/.`,
    `- \`vastness-${version}-docs.zip\`: README, CHANGELOG, LICENSE, NOTICE and docs/.`,
    "- `THIRD_PARTY_NOTICES.txt`: licences of the packages the app bundles.",
    "- `ACCURACY.md`, `build.json` and `SHA256SUMS`.",
    "",
  ].join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [version, accuracyFile] = process.argv.slice(2);
  try {
    const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
    process.stdout.write(releaseNotes({ changelog, version, accuracy: readFileSync(accuracyFile, "utf8") }));
  } catch (e) {
    console.error(`release-notes: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
