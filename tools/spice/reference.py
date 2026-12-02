"""T-106 reference recorder: writes the CK and SCLK test fixtures in testdata/spice and their expected values from
CSPICE (through spiceypy), so tools/spice is checked against NAIF's own code, never against itself.

Not part of the build and not a dependency: run it by hand in a virtual environment with spiceypy installed,
    python -I tools/spice/reference.py <repo> <cache dir with the Voyager kernels>
It rewrites testdata/spice/{synthetic.bc,synthetic.json,frames.json,sclk.json,voyager-1.json,voyager-2.json}.
"""
import json, math, os, sys

import numpy as np
import spiceypy as s

repo, cache = sys.argv[1], sys.argv[2]
out = os.path.join(repo, "testdata", "spice")
rng = np.random.default_rng(106)


def unit_quat():
    q = rng.normal(size=4)
    return q / np.linalg.norm(q)


def cmat_list(m):
    return [[float(x) for x in row] for row in m]


def write(name, obj):
    with open(os.path.join(out, name), "w", newline="\n") as f:
        json.dump(obj, f, indent=1, sort_keys=True)
        f.write("\n")


# ---- synthetic CK: type 2, type 3 with and without angular velocity, overlapping segments ----
bc = os.path.join(out, "synthetic.bc")
if os.path.exists(bc):
    os.remove(bc)
h = s.ckopn(bc, "T-106 synthetic", 0)
# type 2: three intervals of constant rotation rate, instrument -999002, reference J2000
starts = np.array([1000.0, 5000.0, 9000.0])
stops = np.array([3000.0, 8000.0, 9500.0])
quats2 = np.array([unit_quat() for _ in starts])
avs2 = rng.normal(size=(3, 3)) * 1e-3
rates = np.array([0.5, 0.25, 2.0])  # seconds per tick
s.ckw02(h, 1000.0, 9500.0, -999002, "J2000", "t2", 3, starts, stops, quats2, avs2, rates)
# type 3 with angular velocity: 250 records in 3 interpolation intervals (directories of times and starts in use)
n = 250
times = np.cumsum(rng.uniform(5, 40, size=n)) + 100.0
q = unit_quat()
quats3 = []
for i in range(n):
    # a slow random walk so neighbours are close, with an occasional sign flip (q and -q are the same rotation)
    q = q + rng.normal(size=4) * 0.05
    q = q / np.linalg.norm(q)
    quats3.append(q * (-1 if i % 37 == 5 else 1))
quats3 = np.array(quats3)
avs3 = rng.normal(size=(n, 3)) * 1e-4
istarts = np.array([times[0], times[90], times[200]])
s.ckw03(h, times[0], times[-1], -999003, "J2000", True, "t3av", n, times, quats3, avs3, 3, istarts)
# type 3 without angular velocity, 120 intervals of a few records each (directory of starts in use), ECLIPJ2000
m = 400
times_b = np.cumsum(rng.uniform(1, 10, size=m)) + 50.0
quats_b = np.array([unit_quat() for _ in range(m)])
ist_b = np.ascontiguousarray(times_b[::3][:120])
s.ckw03(h, times_b[0], times_b[-1], -999004, "ECLIPJ2000", False, "t3", m, times_b, quats_b, np.zeros((m, 3)), len(ist_b), ist_b)
# a later segment for -999004 over part of the span: later segments take priority
times_c = np.linspace(times_b[100], times_b[150], 11)
quats_c = np.array([unit_quat() for _ in range(11)])
s.ckw03(h, times_c[0], times_c[-1], -999004, "ECLIPJ2000", False, "t3late", 11, times_c, quats_c, np.zeros((11, 3)), 1, np.ascontiguousarray(times_c[:1]))
s.ckcls(h)

s.furnsh(bc)
cases = []


def probe(inst, ref, ticks):
    for t in ticks:
        t = float(t)
        with s.no_found_check():
            cm, clk, found = s.ckgp(inst, t, 0.0, ref)
        cases.append({"inst": inst, "ticks": t, "found": bool(found), "cmat": cmat_list(cm) if found else None})


probe(-999002, "J2000", [999.0, 1000.0, 1500.5, 3000.0, 4000.0, 5000.0, 7777.7, 8000.0, 9000.0, 9250.0, 9500.0, 9600.0])
probe(-999003, "J2000", list(times[[0, 1, 50, 89, 90, 91, 150, 199, 200, 249]]) +
      list(rng.uniform(times[0], times[-1], size=60)) + [times[0] - 1, times[-1] + 1, (times[89] + times[90]) / 2])
probe(-999004, "ECLIPJ2000", list(rng.uniform(times_b[0], times_b[-1], size=80)) + list(times_b[[0, 3, 4, 5, 6, 399]]) +
      [(times_b[2] + times_b[3]) / 2])
s.kclear()
write("synthetic.json", {"cspice": s.tkvrsn("TOOLKIT"), "cases": cases})

# ---- fixed frames: ECLIPJ2000 to ECLIPB1950 ----
write("frames.json", {"cspice": s.tkvrsn("TOOLKIT"),
                      "eclipj2000_to_eclipb1950": cmat_list(s.pxform("ECLIPJ2000", "ECLIPB1950", 0.0)),
                      "j2000_to_eclipj2000": cmat_list(s.pxform("J2000", "ECLIPJ2000", 0.0))})

# ---- SCLK: Voyager 1 type 1 clock, both directions ----
s.furnsh(os.path.join(cache, "vg100051.tsc"))
sc = []
for ticks in [0.0, 576000.0, 169646383.0, 169646400.0, 1.0e9, 2.0e9, 5.0e9, 1.2e10, 2.0e10, 2.5e10, 2.6e10]:
    sc.append({"ticks": ticks, "et": float(s.sct2e(-31, ticks))})
ets = []
for et in [-7.0e8, -5.0e8, -1.0e8, 0.0, 3.0e8, 7.0e8, 8.5e8]:
    ets.append({"et": et, "ticks": float(s.sce2c(-31, et))})
s.kclear()
write("sclk.json", {"cspice": s.tkvrsn("TOOLKIT"), "sclk": "vg100051.tsc", "id": -31, "to_et": sc, "to_ticks": ets})

# ---- the real kernels: ECLIPJ2000 to the bus at random epochs in each one's coverage ----
for craft, sclk, fk, ck, frame in [(1, "vg100051.tsc", "vg1_v02.tf", "vgr1_super_v2.bc", "VG1_SC_BUS"),
                                   (2, "vg200051.tsc", "vg2_v02.tf", "vgr2_super_v2.bc", "VG2_SC_BUS")]:
    for k in (sclk, fk, ck):
        s.furnsh(os.path.join(cache, k))
    cover = s.ckcov(os.path.join(cache, ck), -31000 - 1000 * (craft - 1), False, "INTERVAL", 0.0, "TDB")
    spans = [(cover[2 * i], cover[2 * i + 1]) for i in range(len(cover) // 2)]
    total = sum(b - a for a, b in spans)
    samples = []
    while len(samples) < 300:
        x = rng.uniform(0, total)
        for a, b in spans:
            if x <= b - a:
                et = a + x
                break
            x -= b - a
        samples.append({"et": float(et), "m": cmat_list(s.pxform("ECLIPJ2000", frame, et))})
    samples.sort(key=lambda r: r["et"])
    write(f"voyager-{craft}.json", {"cspice": s.tkvrsn("TOOLKIT"), "kernels": [sclk, fk, ck], "frame": frame,
                                    "from": "ECLIPJ2000", "samples": samples})
    s.kclear()
print("ok")
