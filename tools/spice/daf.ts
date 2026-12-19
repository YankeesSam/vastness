// T-106 (VN-EXT-011): a reader for NAIF's Double precision Array Files (DAF), the container of C-kernels, following
// NAIF's "DAF Required Reading": 1024-byte records; a file record (ID word, ND, NI, the first and last summary
// records, the binary format); linked summary records each followed by a name record. Only the IEEE formats are
// read (LTL-IEEE and BIG-IEEE); the old VAX formats throw. No CSPICE.

const RECORD = 1024;

export interface DafArray {
  /** The array's ND double components (for a CK: start and stop, encoded SCLK ticks). */
  dc: number[];
  /** The NI integer components (for a CK: instrument, reference frame, type, angular velocity flag, begin, end). */
  ic: number[];
  name: string;
}

export interface Daf {
  /** The ID word, for example "DAF/CK". */
  idword: string;
  nd: number;
  ni: number;
  /** Arrays in file order (a later array has priority over an earlier one where both apply). */
  arrays: DafArray[];
  /** The double at 1-based DAF word address `addr`. */
  word(addr: number): number;
}

export function readDaf(bytes: Uint8Array): Daf {
  if (bytes.length < RECORD) throw new Error("DAF: shorter than one record");
  const text = (from: number, n: number): string =>
    String.fromCharCode(...bytes.subarray(from, from + n)).replace(/[\0 ]+$/, "");
  const idword = text(0, 8);
  // "NAIF/DAF" is the ID word of DAFs written before the file type was part of it (the Voyager camera C-kernels)
  if (!idword.startsWith("DAF/") && idword !== "NAIF/DAF") throw new Error(`DAF: ID word ${JSON.stringify(idword)}`);
  const format = text(88, 8);
  if (format !== "LTL-IEEE" && format !== "BIG-IEEE") throw new Error(`DAF: binary format ${JSON.stringify(format)}`);
  const little = format === "LTL-IEEE";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const int = (at: number) => view.getInt32(at, little);
  const nd = int(8);
  const ni = int(12);
  const fward = int(76);
  if (!(nd >= 0 && nd <= 124 && ni >= 2 && ni <= 250)) throw new Error(`DAF: ND ${nd}, NI ${ni}`);
  const words = nd + Math.ceil(ni / 2); // summary size, doubles
  const word = (addr: number): number => {
    const at = (addr - 1) * 8;
    if (!(addr >= 1) || at + 8 > bytes.length) throw new Error(`DAF: word ${addr} outside the file`);
    return view.getFloat64(at, little);
  };

  const arrays: DafArray[] = [];
  const seen = new Set<number>();
  for (let rec = fward; rec !== 0;) {
    if (seen.has(rec) || rec < 2 || rec * RECORD > bytes.length) throw new Error(`DAF: summary record ${rec}`);
    seen.add(rec);
    const base = (rec - 1) * RECORD;
    const next = view.getFloat64(base, little);
    const count = view.getFloat64(base + 16, little);
    for (let k = 0; k < count; k++) {
      const at = base + 24 + k * words * 8;
      const dc: number[] = [];
      for (let i = 0; i < nd; i++) dc.push(view.getFloat64(at + 8 * i, little));
      const ic: number[] = [];
      for (let i = 0; i < ni; i++) ic.push(int(at + 8 * nd + 4 * i));
      arrays.push({ dc, ic, name: text(base + RECORD + k * words * 8, words * 8) });
    }
    rec = next;
  }
  return { idword, nd, ni, arrays, word };
}
