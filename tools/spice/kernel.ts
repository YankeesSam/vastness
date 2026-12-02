// T-106: NAIF text kernels (SCLK, FK), following "Kernel Required Reading": only lines between a "\begindata" and a
// "\begintext" that stand alone on their line are data; assignments NAME = ( values ) and NAME += ( values ), values
// numbers (D or E exponent), quoted strings ('' for a quote) or @dates (kept as strings). No CSPICE.

export type KernelValue = number | string;

export function readTextKernel(text: string): Map<string, KernelValue[]> {
  const pool = new Map<string, KernelValue[]>();
  let data = false;
  const chunks: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (t === "\\begindata") data = true;
    else if (t === "\\begintext") data = false;
    else if (data) chunks.push(line);
  }
  const src = chunks.join("\n");
  const token =
    /\s*(?:([A-Za-z0-9_\-.:/@$&+*]+?)\s*(\+?=)|(\()|(\))|'((?:[^']|'')*)'|(@[^\s,)]+)|([-+]?[0-9.]+(?:[DdEe][-+]?\d+)?)|(,))/y;
  let at = 0;
  let name: string | null = null;
  let values: KernelValue[] = [];
  let open = false;
  const fail = () => {
    throw new Error(`text kernel: cannot read near ${JSON.stringify(src.slice(at, at + 40))}`);
  };
  const finish = () => {
    if (name !== null) {
      const before = pool.get(name);
      pool.set(name, append && before ? [...before, ...values] : values);
    }
    name = null;
    values = [];
  };
  let append = false;
  while (at < src.length) {
    if (/^\s*$/.test(src.slice(at))) break;
    token.lastIndex = at;
    const m = token.exec(src);
    if (!m) fail();
    at = token.lastIndex;
    const [, key, op, lp, rp, str, date, num] = m!;
    if (key !== undefined) {
      if (open) fail();
      finish();
      name = key;
      append = op === "+=";
    } else if (lp !== undefined) {
      if (open || name === null) fail();
      open = true;
    } else if (rp !== undefined) {
      if (!open) fail();
      open = false;
      finish();
    } else if (str !== undefined) values.push(str.replace(/''/g, "'"));
    else if (date !== undefined) values.push(date);
    else if (num !== undefined) values.push(Number(num.replace(/[Dd]/, "e")));
    // a single value may stand without parentheses
    if (!open && name !== null && (str !== undefined || date !== undefined || num !== undefined)) finish();
  }
  if (open) fail();
  finish();
  return pool;
}

export function numbers(pool: Map<string, KernelValue[]>, name: string): number[] {
  const v = pool.get(name);
  if (!v || v.some((x) => typeof x !== "number")) throw new Error(`text kernel: no numbers ${name}`);
  return v as number[];
}
