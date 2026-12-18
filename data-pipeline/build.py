"""Rebuild the distributable data and its source ledger from public read-only endpoints."""

import json
from hashlib import sha256

from cache import RAW
from damage import extract_damage
from domain import choose
from mesh import build
from observations import RESULTS, SITE, fetch, save
from rain import HOURLY, QUARTER, WINDOWS, extract
from registration import control_points


def manifest():
    filenames = ["3dep.json", "x60y451.tif", "x60y452.tif", "cmpg-x60y451.tif", "cmpg-x60y452.tif"]
    filenames += [
        name + ".json"
        for name in (
            "sensors",
            "events",
            "may-city",
            "buildings",
            "lots",
            "inlets",
            "gi",
            "regulated",
            "medians",
            "streets",
            "pavement",
            "parks",
            "rail",
            "railbed",
        )
    ]
    filenames += ["gauge-" + date + ".csv" for date in WINDOWS]
    filenames += [file.name for key in (QUARTER, HOURLY) for file in RAW.glob(key + "-*.grib2.gz")]
    sources = {}
    for name in sorted(filenames):
        file = RAW / name
        record = json.loads((RAW / (name + ".source.json")).read_bytes())
        assert sha256(file.read_bytes()).hexdigest() == record["sha256"], name
        sources[name] = record
    derived = {}
    for name in ["site.json", "grid.gz", "buildings.gz", "streets.gz", "storms.json", "catchment.gz"]:
        payload = (SITE / name).read_bytes()
        derived[name] = {"sha256": sha256(payload).hexdigest(), "bytes": len(payload)}
    save(RESULTS / "inputs.json", {"sources": sources, "processed": derived})
    print(f"{len(sources)} verified sources, {len(derived)} scenario files")


if __name__ == "__main__":
    sensors, _, _ = fetch()
    build(choose(sensors))
    extract()
    manifest()
    extract_damage()
    control_points()
