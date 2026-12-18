"""Independent reference for VN-INF-022 (T-252): Skyfield 1.55 (python-sgp4 2.27, Vallado's C++ SGP4 port; Skyfield's
own TEME to ITRS rotation and WGS-84 observer; JPL DE421 for the Sun) finds the passes of the elements in
elements.json over two places for three days. Run once by hand (session 83) and the output committed:

    python -m venv sf && sf/bin/pip install skyfield==1.55
    sf/bin/python testdata/passes/make_reference.py > testdata/passes/reference.json

de421.bsp is downloaded by Skyfield from NAIF into the working directory on first run (not committed).
"""
import json
import pathlib

from skyfield.api import EarthSatellite, load, wgs84
from skyfield.sgp4lib import Satrec
from sgp4 import omm

here = pathlib.Path(__file__).parent
ts = load.timescale()
eph = load("de421.bsp")
sun, earth = eph["sun"], eph["earth"]
els = json.loads((here / "elements.json").read_text())["satellites"]
places = [
    {"name": "New York", "lat": 40.7128, "lon": -74.006, "height": 10},
    {"name": "Houston", "lat": 29.7604, "lon": -95.3698, "height": 15},
]
t0 = ts.utc(2026, 12, 15)
t1 = ts.utc(2026, 12, 18)
out = {"generator": "Skyfield 1.55, python-sgp4 2.27, DE421", "start": "2026-12-15T00:00:00Z", "days": 3, "places": []}


def iso(t):
    return t.utc_strftime("%Y-%m-%dT%H:%M:%SZ")


for p in places:
    obs = wgs84.latlon(p["lat"], p["lon"], elevation_m=p["height"])
    pr = {**p, "passes": []}
    for e in els:
        sat_rec = Satrec()
        fields = {"CLASSIFICATION_TYPE": "U", "EPHEMERIS_TYPE": "0", **{k: str(v) for k, v in e["omm"].items()}}
        omm.initialize(sat_rec, fields)
        sat = EarthSatellite.from_satrec(sat_rec, ts)
        times, kinds = sat.find_events(obs, t0, t1, altitude_degrees=0.0)
        cur = {}
        for t, k in zip(times, kinds):
            alt, az, dist = (sat - obs).at(t).altaz()
            ev = {"t": iso(t), "az": round(az.degrees, 2), "alt": round(alt.degrees, 2)}
            if k == 0:
                cur = {"norad": e["norad"], "rise": ev}
            elif k == 1 and "rise" in cur:
                cur["max"] = ev
                cur["sunlit"] = bool(sat.at(t).is_sunlit(eph))
                salt = (earth + obs).at(t).observe(sun).apparent().altaz()[0].degrees
                cur["sunAlt"] = round(salt, 2)
                cur["range"] = round(dist.km, 1)
            elif k == 2 and "max" in cur:
                cur["set"] = ev
                pr["passes"].append(cur)
                cur = {}
    pr["passes"].sort(key=lambda x: x["rise"]["t"])
    out["places"].append(pr)
print(json.dumps(out, indent=2, sort_keys=True))
