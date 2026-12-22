// T-236 (VN-DAT-011): `npm run refresh-feeds`. Refreshes the build-time feeds other than the ephemerides, one after
// another through each feed's own build (its polite client and cache, tools/net/polite.ts), and writes a Markdown
// summary of what changed. A feed whose build fails gets its last files back, byte for byte, and is named in the
// summary; the others go on. The weekly workflow (.github/workflows/refresh-feeds.yml, T-237) runs this, then the
// unit tests, and opens one pull request with the summary as its body.
//
//   npm run refresh-feeds [-- --summary=feeds-summary.md] [--now=2026-12-14] [--only=donki,neo] [--no-network]
//
// --no-network runs every build offline on its cache, with the dates left as they are: a dry run that should change
// nothing. Without it the span ends move to --now (default today, UTC): DONKI's in data/spaceweather.json, and the
// close-approach window's start in data/neo.json; feeds whose URLs never change are asked again with --refresh.

import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export interface Feed {
  name: string;
  /** What the summary calls it. */
  title: string;
  /** The build script under tools/. */
  script: string;
  /** Arguments on a network run (offline runs get --offline instead). */
  refreshArgs: string[];
  /** Files and folders (trailing slash) the build writes, relative to the repository; restored when it fails. */
  outputs: string[];
  /** On a network run, before the build: moves the feed's span to `day`; returns what moved. In `outputs`. */
  prepare?: (root: string, day: string) => string[];
}

/** In run order: CDAW and the Sun images read the DONKI file written before them. */
export const FEEDS: Feed[] = [
  {
    name: "donki",
    title: "DONKI CMEs, storms and shocks",
    script: "tools/donki/build.ts",
    refreshArgs: [],
    outputs: ["data/spaceweather.json", "public/spaceweather/donki.json"],
    prepare: (root, day) => moveDate(root, "data/spaceweather.json", "end", day, "DONKI span end"),
  },
  {
    name: "cdaw",
    title: "CDAW CME masses and energies",
    script: "tools/cdaw/build.ts",
    refreshArgs: ["--refresh"],
    outputs: ["public/spaceweather/cdaw.json"],
  },
  {
    name: "swpc",
    title: "SWPC solar wind, Kp and OVATION aurora",
    script: "tools/swpc/build.ts",
    refreshArgs: ["--refresh"],
    outputs: ["public/spaceweather/swpc.json", "public/spaceweather/ovation.json"],
  },
  {
    name: "srs",
    title: "SWPC solar region summaries",
    script: "tools/swpc/srs-build.ts",
    refreshArgs: ["--refresh"],
    outputs: ["data/srs.json", "public/spaceweather/srs/"],
  },
  {
    name: "dsn",
    title: "DSN Now snapshot",
    script: "tools/dsn/build.ts",
    refreshArgs: ["--refresh"],
    outputs: ["public/dsn/dsn.json"],
  },
  {
    name: "neo",
    title: "Close approaches, Sentry, Scout, fireballs and orbit covariances",
    script: "tools/neo/build.ts",
    refreshArgs: ["--refresh"],
    outputs: [
      "data/neo.json",
      "public/neo/close-approaches.json",
      "public/neo/hazard.json",
      "public/neo/uncertainty.json",
    ],
    prepare: (root, day) => moveDate(root, "data/neo.json", "build_date", day, "close-approach window start"),
  },
  {
    name: "sun",
    title: "Helioviewer Sun images for the storm days",
    script: "tools/helioviewer/build.ts",
    refreshArgs: [],
    outputs: ["data/sun.json", "public/sun/"],
  },
];

/** The files of `outputs` as they are now: path to bytes (a folder by its files, one level). */
export type Snapshot = Map<string, Buffer>;

export function snapshot(root: string, outputs: string[]): Snapshot {
  const s: Snapshot = new Map();
  for (const o of outputs) {
    const p = join(root, o);
    if (o.endsWith("/")) {
      if (!existsSync(p)) continue;
      for (const f of readdirSync(p).sort()) s.set(o + f, readFileSync(join(p, f)));
    } else if (existsSync(p)) s.set(o, readFileSync(p));
  }
  return s;
}

/** Puts the files of `before` back and removes files under `outputs` that it did not have. */
export function restore(root: string, outputs: string[], before: Snapshot): void {
  for (const f of snapshot(root, outputs).keys()) if (!before.has(f)) rmSync(join(root, f));
  for (const [f, b] of before) writeFileSync(join(root, f), b);
}

export interface FileChange {
  file: string;
  change: "added" | "removed" | "changed";
  bytesBefore: number;
  bytesAfter: number;
}

export function diffSnapshots(before: Snapshot, after: Snapshot): FileChange[] {
  const out: FileChange[] = [];
  for (const f of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const a = before.get(f);
    const b = after.get(f);
    if (a && b && a.equals(b)) continue;
    out.push({
      file: f,
      change: !a ? "added" : !b ? "removed" : "changed",
      bytesBefore: a?.length ?? 0,
      bytesAfter: b?.length ?? 0,
    });
  }
  return out;
}

export interface FeedResult {
  feed: Feed;
  ok: boolean;
  /** The last lines of the build's output when it failed. */
  error?: string;
  /** Span dates moved before the build (none when it failed: they went back with its files). */
  moved: string[];
  changes: FileChange[];
}

/** Runs one build; rejects when it fails. */
export type Runner = (feed: Feed, args: string[]) => Promise<void>;

/**
 * Sets the first `"key": "YYYY-MM-DD"` in a JSON file to `day`, keeping the rest of the text as it is. Returns what
 * moved, or nothing when it was already `day`.
 */
export function moveDate(root: string, file: string, key: string, day: string, what: string): string[] {
  const p = join(root, file);
  const text = readFileSync(p, "utf8");
  const re = new RegExp(`("${key}":\\s*")(\\d{4}-\\d{2}-\\d{2})"`);
  const m = re.exec(text);
  if (!m) throw new Error(`${file}: no "${key}" date`);
  if (m[2] === day) return [];
  writeFileSync(p, text.replace(re, `$1${day}"`));
  return [`${what} ${m[2]} -> ${day}`];
}

export async function refreshFeeds(
  root: string,
  feeds: Feed[],
  run: Runner,
  opts: { offline: boolean; day: string },
): Promise<FeedResult[]> {
  const results: FeedResult[] = [];
  for (const feed of feeds) {
    const before = snapshot(root, feed.outputs);
    let moved: string[] = [];
    try {
      if (!opts.offline && feed.prepare) moved = feed.prepare(root, opts.day);
      await run(feed, opts.offline ? ["--offline"] : feed.refreshArgs);
      results.push({ feed, ok: true, moved, changes: diffSnapshots(before, snapshot(root, feed.outputs)) });
    } catch (e) {
      restore(root, feed.outputs, before);
      const error = String((e as Error).message ?? e)
        .trim()
        .split("\n")
        .slice(-3)
        .join(" / ");
      results.push({ feed, ok: false, error, moved: [], changes: [] });
    }
  }
  return results;
}

const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`;

/** The pull request body: what changed per feed, and each feed that failed and kept its last files. */
export function feedsSummary(results: FeedResult[], day: string): string {
  const moved = results.flatMap((r) => r.moved);
  const lines = [`## Feed refresh ${day} (VN-DAT-011)`, ""];
  const failed = results.filter((r) => !r.ok);
  const changed = results.filter((r) => r.ok && r.changes.length);
  lines.push(
    `${changed.length} of ${results.length} feeds changed; ${failed.length} failed and kept their last committed files.`,
    "",
  );
  if (moved.length) lines.push(...moved.map((m) => `- ${m}`), "");
  lines.push("| Feed | Result | Files |", "|---|---|---|");
  for (const r of results) {
    const result = !r.ok ? "**failed**, last files kept" : r.changes.length ? "changed" : "unchanged";
    const files = r.changes.length
      ? r.changes
          .map(
            (c) =>
              `${c.file} ${c.change}${c.change === "changed" ? ` (${kb(c.bytesBefore)} -> ${kb(c.bytesAfter)})` : ""}`,
          )
          .join("<br>")
      : "";
    lines.push(`| ${r.feed.title} (\`${r.feed.name}\`) | ${result} | ${files} |`);
  }
  if (failed.length) {
    lines.push("", "### Failed feeds", "");
    for (const r of failed) lines.push(`- \`${r.feed.name}\`: ${r.error ?? "failed"}`);
  }
  return lines.join("\n") + "\n";
}

async function main(): Promise<void> {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const offline = process.argv.includes("--no-network");
  const day = arg("now") ?? new Date().toISOString().slice(0, 10);
  const only = arg("only")?.split(",");
  const feeds = only ? FEEDS.filter((f) => only.includes(f.name)) : FEEDS;
  const exec = promisify(execFile);
  const run: Runner = async (feed, args) => {
    console.log(`${feed.name}: node ${feed.script} ${args.join(" ")}`);
    try {
      await exec(process.execPath, ["--experimental-strip-types", "--no-warnings", feed.script, ...args], {
        cwd: root,
        maxBuffer: 64 * 1024 * 1024,
        env: process.env,
      });
    } catch (e) {
      const x = e as { stderr?: string; stdout?: string; message: string };
      throw new Error((x.stderr || x.stdout || x.message).trim());
    }
  };
  const results = await refreshFeeds(root, feeds, run, { offline, day });
  const summary = feedsSummary(results, day);
  const out = arg("summary");
  if (out) writeFileSync(out, summary);
  console.log(summary);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
