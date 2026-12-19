"""T-258 reference recorder (VN-CAM-007): the ride-along fixtures in testdata/spice and their expected values from
CSPICE (through spiceypy), so tools/spice and the shipped camera pointing are checked against NAIF's own code.

Not part of the build and not a dependency: run it by hand in a virtual environment with spiceypy installed,
    python -I tools/spice/reference_ride.py <repo> <dir with the Voyager kernels: SCLK, FK, IK and the qmw_na CKs>
It rewrites testdata/spice/{synthetic1.bc,ride.json}.
"""
import json, os, sys

import numpy as np
import spiceypy as s

repo, cache = sys.argv[1], sys.argv[2]
out = os.path.join(repo, "testdata", "spice")
rng = np.random.default_rng(258)
TOL_S = 600.0  # the ride-along tolerance: the nearest image within 10 minutes


def cmat_list(m):
    return [[float(x) for x in row] for row in m]


def unit_quat():
    q = rng.normal(size=4)
    return q / np.linalg.norm(q)


# ---- synthetic type 1 CK: 250 discrete records (time directories in use), B1950, without and with angular velocity ----
bc = os.path.join(out, "synthetic1.bc")
if os.path.exists(bc):
    os.remove(bc)
h = s.ckopn(bc, "T-258 synthetic", 0)
n = 250
times = np.cumsum(rng.uniform(50, 150, size=n)) + 1000.0
quats = np.array([unit_quat() for _ in range(n)])
s.ckw01(h, times[0], times[-1], -999001, "B1950", False, "t1", n, times, quats, np.zeros((n, 3)))
times_v = times[:20] + 7.0
s.ckw01(h, times_v[0], times_v[-1], -999011, "J2000", True, "t1av", 20, times_v,
        np.array([unit_quat() for _ in range(20)]), rng.normal(size=(20, 3)) * 1e-3)
s.ckcls(h)
s.furnsh(bc)
cases = []
for t in list(times[[0, 1, 99, 100, 101, 249]]) + list(rng.uniform(times[0] - 200, times[-1] + 200, size=80)):
    for tol in (0.0, 30.0):
        with s.no_found_check():
            cm, clk, found = s.ckgp(-999001, float(t), tol, "ECLIPJ2000")
        cases.append({"inst": -999001, "ticks": float(t), "tol": tol, "found": bool(found),
                      "at": float(clk) if found else None, "cmat": cmat_list(cm) if found else None})
for t in times_v[[0, 5, 19]]:
    with s.no_found_check():
        cm, clk, found = s.ckgp(-999011, float(t), 0.0, "ECLIPJ2000")
    cases.append({"inst": -999011, "ticks": float(t), "tol": 0.0, "found": bool(found), "at": float(clk), "cmat": cmat_list(cm)})
s.kclear()

# ---- the Voyager narrow-angle pointing (QMW CKs), the cameras' fixed frames and fields of view ----
craft = {}
for n_ in (1, 2):
    sclk, fk = f"vg{n_}00051.tsc", f"vg{n_}_v02.tf"
    cks = [f"vg{n_}_jup_qmw_na.bc", f"vg{n_}_sat_qmw_na.bc"]
    for k in [sclk, fk, f"vg{n_}_issna_v02.ti", f"vg{n_}_isswa_v01.ti", *cks]:
        s.furnsh(os.path.join(cache, k))
    sc = -30 - n_
    inst = -31001 - 1000 * (n_ - 1)
    rate = None
    records = []
    for ck in cks:
        hd = s.dafopr(os.path.join(cache, ck))
        s.dafbfs(hd)
        s.daffna()
        dc, ic = s.dafus(s.dafgs(), 2, 6)
        b, e = int(ic[4]), int(ic[5])
        m = int(s.dafgda(hd, e, e)[0])
        ticks = np.array(s.dafgda(hd, b + 4 * m, b + 5 * m - 1))
        s.dafcls(hd)
        records.append(ticks)
    samples = []
    for ticks in records:
        ets = np.array([s.sct2e(sc, t) for t in ticks])
        picks = list(ets[rng.integers(0, len(ets), size=60)])  # at an image (within a microsecond)
        picks += list(ets[rng.integers(0, len(ets), size=60)] + rng.uniform(-900, 900, size=60))  # near one
        picks += list(rng.uniform(ets[0] - 3600, ets[-1] + 3600, size=30))  # anywhere in the encounter
        for et in picks:
            et = float(et)
            c = s.sce2c(sc, et)
            # the tolerance in ticks at this point of the clock (48 s are 800 ticks)
            tol = s.sce2c(sc, et + TOL_S) - c
            with s.no_found_check():
                cm, clk, found = s.ckgp(inst, c, tol, "ECLIPJ2000")
            samples.append({"et": et, "found": bool(found), "image_et": float(s.sct2e(sc, clk)) if found else None,
                            "m": cmat_list(cm) if found else None})
    samples.sort(key=lambda r: r["et"])
    fov = {}
    for name, code in ((f"VG{n_}_ISSNA", -31101 - 1000 * (n_ - 1)), (f"VG{n_}_ISSWA", -31102 - 1000 * (n_ - 1))):
        shape, frame, bsight, nb, bounds = s.getfov(code, 4)
        fov[name] = {"code": int(code), "shape": shape, "frame": frame, "boresight": [float(x) for x in bsight],
                     "corners": [[float(x) for x in c] for c in bounds[:nb]]}
    craft[f"voyager-{n_}"] = {
        "inst": inst,
        "kernels": [sclk, fk, *cks],
        "tolerance_s": TOL_S,
        "na_to_wa": cmat_list(s.pxform(f"VG{n_}_ISSNA", f"VG{n_}_ISSWA", 0.0)),
        "fov": fov,
        "samples": samples,
    }
    s.kclear()

with open(os.path.join(out, "ride.json"), "w", newline="\n") as f:
    json.dump({"cspice": s.tkvrsn("TOOLKIT"), "synthetic1": cases, "craft": craft}, f, indent=1, sort_keys=True)
    f.write("\n")
print("ok")
