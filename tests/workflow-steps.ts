// T-235, T-237: the steps of a GitHub Actions job read from the workflow text, enough to check their order and
// that none is skipped past or allowed to fail. Not a YAML parser: the workflows here keep one job's steps as a block
// list under `steps:`, two spaces per level, as the repository's prettier writes them.

export interface WorkflowStep {
  name?: string;
  uses?: string;
  /** The command, a block scalar's lines joined with newlines. */
  run?: string;
  if?: string;
  continueOnError?: string;
}

/** The steps of the first `steps:` list in `yml` (or of the one after `job:` when given). */
export function workflowSteps(yml: string, job?: string): WorkflowStep[] {
  const lines = yml.split("\n");
  let i = job ? lines.findIndex((l) => l.trimEnd() === `  ${job}:`) : 0;
  if (i < 0) throw new Error(`no job ${job}`);
  while (i < lines.length && lines[i]!.trim() !== "steps:") i++;
  if (i >= lines.length) throw new Error("no steps");
  const indent = lines[i]!.indexOf("steps:") + 2;
  const dash = " ".repeat(indent) + "- ";
  const steps: WorkflowStep[] = [];
  let block: string[] = [];
  const flush = (): void => {
    if (!block.length) return;
    const s: WorkflowStep = {};
    for (let k = 0; k < block.length; k++) {
      const m = /^\s*(name|uses|run|if|continue-on-error):\s*(.*)$/.exec(block[k]!);
      if (!m || block[k]!.length - block[k]!.trimStart().length !== indent + 2) continue;
      let v = m[2]!;
      if (v === "|" || v === ">") {
        const body: string[] = [];
        while (k + 1 < block.length && (block[k + 1]!.startsWith(" ".repeat(indent + 4)) || !block[k + 1]!.trim()))
          body.push(block[++k]!.slice(indent + 4));
        v = body.join("\n").trim();
      }
      if (m[1] === "continue-on-error") s.continueOnError = v;
      else s[m[1] as "name" | "uses" | "run" | "if"] = v;
    }
    steps.push(s);
    block = [];
  };
  for (i++; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.trim() && !l.startsWith(" ".repeat(indent))) break;
    if (l.startsWith(dash)) {
      flush();
      block.push(" ".repeat(indent + 2) + l.slice(dash.length));
    } else if (l.trim().startsWith("#") && block.length === 0) continue;
    else block.push(l);
  }
  flush();
  return steps;
}

/**
 * Problems with a job that must run every `gates` command before the step whose run matches `action`: a gate missing
 * or after it, or a gate, the action or anything between them able to run after a failure (`if:` or
 * continue-on-error). GitHub runs a step with no `if:` only when every step before it succeeded.
 */
export function gateProblems(steps: WorkflowStep[], gates: string[], action: RegExp): string[] {
  const out: string[] = [];
  const at = steps.findIndex((s) => s.run !== undefined && action.test(s.run));
  if (at < 0) return [`no step runs ${action}`];
  const first = Math.min(...gates.map((g) => steps.findIndex((s) => s.run === g)).map((i) => (i < 0 ? at : i)));
  for (const g of gates) {
    const i = steps.findIndex((s) => s.run === g);
    if (i < 0 || i > at) out.push(`${g} does not run before ${action}`);
  }
  for (const s of steps.slice(first, at + 1)) {
    if (s.if !== undefined) out.push(`${s.name ?? s.run}: if: ${s.if}`);
    if (s.continueOnError !== undefined) out.push(`${s.name ?? s.run}: continue-on-error`);
  }
  return out;
}
