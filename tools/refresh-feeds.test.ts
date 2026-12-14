import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gateProblems, workflowSteps } from "../tests/workflow-steps.ts";
import { FEEDS, feedsSummary, moveDate, refreshFeeds, type Feed, type Runner } from "./refresh-feeds.ts";

const repo = new URL("../", import.meta.url);
let dir = "";
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = "";
});

/** A scratch repository with the committed copies of `files` (F1: the shipped feed files as they are). */
function scratch(files: string[]): string {
  dir = mkdtempSync(join(tmpdir(), "vastness-feeds-"));
  for (const f of files) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), readFileSync(new URL(f, repo)));
  }
  return dir;
}

describe("weekly feed refresh, pipeline side (T-236)", () => {
  it("VN-DAT-011: covers DONKI and CDAW, SWPC wind, Kp and OVATION, region summaries, DSN, Sentry, Scout, fireballs and Sun images, each a build that exists", () => {
    expect(FEEDS.map((f) => f.name)).toEqual(["donki", "cdaw", "swpc", "srs", "dsn", "neo", "sun"]);
    // CDAW and the Sun images read the DONKI file, so DONKI goes first
    expect(FEEDS.findIndex((f) => f.name === "donki")).toBeLessThan(FEEDS.findIndex((f) => f.name === "cdaw"));
    expect(FEEDS.findIndex((f) => f.name === "donki")).toBeLessThan(FEEDS.findIndex((f) => f.name === "sun"));
    for (const f of FEEDS) {
      expect(existsSync(new URL(f.script, repo)), f.script).toBe(true);
      const src = readFileSync(new URL(f.script, repo), "utf8");
      // each build goes through the polite client and takes the flags it is given
      expect(src, f.script).toContain("PoliteClient");
      for (const a of [...f.refreshArgs, "--offline"]) expect(src, `${f.script} ${a}`).toContain(`"${a}"`);
      for (const o of f.outputs) expect(existsSync(new URL(o, repo)), o).toBe(true);
    }
    const all = FEEDS.flatMap((f) => f.outputs).join(" ");
    for (const o of [
      "donki.json",
      "cdaw.json",
      "swpc.json",
      "ovation.json",
      "srs/",
      "dsn.json",
      "hazard.json",
      "public/sun/",
    ])
      expect(all).toContain(o);
  });

  it("VN-DAT-011: a failed feed keeps its file and is named; the others go on and their changes are listed", async () => {
    const root = scratch([
      "data/spaceweather.json",
      "public/spaceweather/donki.json",
      "public/dsn/dsn.json",
      "data/neo.json",
    ]);
    const committed = {
      sw: readFileSync(join(root, "data/spaceweather.json")),
      donki: readFileSync(join(root, "public/spaceweather/donki.json")),
      neo: readFileSync(join(root, "data/neo.json")),
    };
    const feeds: Feed[] = [
      FEEDS.find((f) => f.name === "donki")!,
      { ...FEEDS.find((f) => f.name === "dsn")!, outputs: ["public/dsn/dsn.json"] },
      { ...FEEDS.find((f) => f.name === "neo")!, outputs: ["data/neo.json", "public/neo/"] },
    ];
    const calls: string[] = [];
    const run: Runner = async (feed, args) => {
      calls.push(`${feed.name} ${args.join(" ")}`);
      if (feed.name === "donki") {
        // half-written when it fails: a truncated file and a stray one
        writeFileSync(join(root, "public/spaceweather/donki.json"), "{");
        throw new Error("DONKI: HTTP 503 Service Unavailable\n  at get");
      }
      if (feed.name === "dsn") writeFileSync(join(root, "public/dsn/dsn.json"), '{"new":1}\n');
      if (feed.name === "neo") {
        mkdirSync(join(root, "public/neo"), { recursive: true });
        writeFileSync(join(root, "public/neo/hazard.json"), "{}\n");
      }
    };
    const results = await refreshFeeds(root, feeds, run, { offline: false, day: "2026-12-14" });
    expect(calls).toEqual(["donki ", "dsn --refresh", "neo --refresh"]);
    // DONKI failed: its file and the span it moved are back as committed
    expect(readFileSync(join(root, "public/spaceweather/donki.json")).equals(committed.donki)).toBe(true);
    expect(readFileSync(join(root, "data/spaceweather.json")).equals(committed.sw)).toBe(true);
    expect(results.map((r) => [r.feed.name, r.ok])).toEqual([
      ["donki", false],
      ["dsn", true],
      ["neo", true],
    ]);
    expect(results[1]!.changes.map((c) => [c.file, c.change])).toEqual([["public/dsn/dsn.json", "changed"]]);
    expect(results[2]!.changes.map((c) => [c.file, c.change])).toEqual([
      ["data/neo.json", "changed"],
      ["public/neo/hazard.json", "added"],
    ]);
    expect(readFileSync(join(root, "data/neo.json"), "utf8")).toContain('"build_date": "2026-12-14"');
    expect(readFileSync(join(root, "data/neo.json"), "utf8").replace("2026-12-14", "")).toBe(
      committed.neo.toString().replace(/"build_date": "[\d-]+"/, '"build_date": ""'),
    );

    const s = feedsSummary(results, "2026-12-14");
    expect(s).toContain("## Feed refresh 2026-12-14 (VN-DAT-011)");
    expect(s).toContain("2 of 3 feeds changed; 1 failed and kept their last committed files.");
    expect(s).toMatch(/\| DONKI CMEs, storms and shocks \(`donki`\) \| \*\*failed\*\*, last files kept \|/);
    expect(s).toContain("- `donki`: DONKI: HTTP 503 Service Unavailable /   at get");
    expect(s).toContain("public/dsn/dsn.json changed");
    expect(s).toMatch(/- close-approach window start [\d-]+ -> 2026-12-14/);
    expect(s).not.toContain("DONKI span end");
    expect(feedsSummary(results, "2026-12-14")).toBe(s);
  });

  it("VN-DAT-011: --no-network runs each build offline and moves no dates", async () => {
    const root = scratch(["data/spaceweather.json", "data/neo.json"]);
    const before = readFileSync(join(root, "data/neo.json"));
    const args: string[][] = [];
    const results = await refreshFeeds(root, FEEDS, async (_f, a) => void args.push(a), {
      offline: true,
      day: "2030-01-01",
    });
    expect(args.every((a) => a.join() === "--offline")).toBe(true);
    expect(readFileSync(join(root, "data/neo.json")).equals(before)).toBe(true);
    expect(results.every((r) => r.ok && r.changes.length === 0 && r.moved.length === 0)).toBe(true);
    expect(feedsSummary(results, "2030-01-01")).toContain("0 of 7 feeds changed; 0 failed");
  });

  it("VN-DAT-011: moveDate changes only the date and says what moved", () => {
    const root = scratch(["data/spaceweather.json"]);
    const text = readFileSync(join(root, "data/spaceweather.json"), "utf8");
    const end = /"end": "([\d-]+)"/.exec(text)![1]!;
    expect(moveDate(root, "data/spaceweather.json", "end", "2027-01-05", "DONKI span end")).toEqual([
      `DONKI span end ${end} -> 2027-01-05`,
    ]);
    expect(readFileSync(join(root, "data/spaceweather.json"), "utf8")).toBe(text.replace(end, "2027-01-05"));
    expect(moveDate(root, "data/spaceweather.json", "end", "2027-01-05", "x")).toEqual([]);
    expect(() => moveDate(root, "data/spaceweather.json", "nope", "2027-01-05", "x")).toThrow(/no "nope" date/);
  });
});

describe("weekly feed refresh, workflow (T-237)", () => {
  const yml = readFileSync(new URL(".github/workflows/refresh-feeds.yml", repo), "utf8");
  const PR = /gh pr create/;

  it("VN-DAT-011: weekly and on demand, the feeds then the unit tests, and one pull request only when they pass", () => {
    expect(yml).toMatch(/schedule:\n\s+- cron: "[\d*]+ [\d*]+ \* \* \d"/);
    expect(yml).toContain("workflow_dispatch:");
    expect(yml).toContain("NASA_API_KEY: ${{ secrets.NASA_API_KEY }}");
    const steps = workflowSteps(yml, "refresh");
    const runs = steps.map((s) => s.run ?? s.uses ?? "");
    const order = [/^npm ci$/, /^actions\/cache@/, /^npm run refresh-feeds -- --summary=/, /^npm test$/, PR];
    const at = order.map((re) => runs.findIndex((r) => re.test(r)));
    for (const [i, re] of order.entries()) expect(at[i], String(re)).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(gateProblems(steps, ["npm test"], PR)).toEqual([]);
    // the refresh itself never fails the run for one feed: failures are in the summary
    expect(steps.find((s) => s.run?.startsWith("npm run refresh-feeds"))!.continueOnError).toBeUndefined();
    expect(steps.at(-1)!.run).toContain('cat "$RUNNER_TEMP/summary.md"');
    expect(steps.filter((s) => s.run && PR.test(s.run))).toHaveLength(1);
  });

  it("VN-DAT-011: the pull request step commits every file a feed writes", () => {
    const pr = workflowSteps(yml, "refresh").at(-1)!.run!;
    const paths = /paths="([^"]+)"/.exec(pr)![1]!.split(" ");
    for (const o of FEEDS.flatMap((f) => f.outputs)) {
      const covered = paths.some((p) => o === p || o.startsWith(`${p}/`) || o === `${p}/`);
      expect(covered, o).toBe(true);
    }
    expect(pr).toContain("git add -A -- $paths");
  });
});
