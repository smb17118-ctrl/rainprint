"""Read the browser's CAD output with the existing GDAL DXF driver.

On Windows the Rasterio wheel includes the GDAL library. Otherwise run the
same check against the installed GDAL shared object. No data is downloaded.
"""

import csv
import ctypes as ct
import ctypes.util
import gzip
import json
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[1]
BASE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "test-results/cad/plan"


def read_dxf(path):
    dlls = Path(rasterio.__file__).resolve().parents[1] / "rasterio.libs"
    name = next(dlls.glob("gdal-*.dll"), None) if sys.platform == "win32" else None
    name = name or ctypes.util.find_library("gdal")
    if not name:
        raise RuntimeError("No GDAL shared library found")
    gdal = ct.CDLL(str(name))
    ptr, string, integer, real = ct.c_void_p, ct.c_char_p, ct.c_int, ct.c_double

    def symbol(key, return_type, *args):
        fn = getattr(gdal, key)
        fn.restype, fn.argtypes = return_type, list(args)
        return fn

    register = symbol("GDALAllRegister", None)
    register()
    open_dataset = symbol("GDALOpenEx", ptr, string, ct.c_uint, ptr, ptr, ptr)
    close_dataset = symbol("GDALClose", None, ptr)
    get_layer = symbol("GDALDatasetGetLayer", ptr, ptr, integer)
    feature = symbol("OGR_L_GetNextFeature", ptr, ptr)
    destroy = symbol("OGR_F_Destroy", None, ptr)
    field = symbol("OGR_F_GetFieldIndex", integer, ptr, string)
    value = symbol("OGR_F_GetFieldAsString", string, ptr, integer)
    geometry = symbol("OGR_F_GetGeometryRef", ptr, ptr)
    count = symbol("OGR_G_GetPointCount", integer, ptr)
    x = symbol("OGR_G_GetX", real, ptr, integer)
    y = symbol("OGR_G_GetY", real, ptr, integer)
    dataset = open_dataset(str(path.resolve()).encode(), 4, None, None, None)
    assert dataset, path
    records = []
    try:
        layer = get_layer(dataset, 0)
        assert layer
        while record := feature(layer):
            try:
                index = field(record, b"Layer")
                assert index >= 0
                category = value(record, index).decode()
                g = geometry(record)
                assert g and count(g) == 5, "Expected a closed cell"
                coords = np.array([(x(g, i), y(g, i)) for i in range(5)])
                records.append((category, coords))
            finally:
                destroy(record)
    finally:
        close_dataset(dataset)
    return records


def survey_groups(features, schedule):
    """Rebuild field stops from the cell IDs and footprint raster, independently of JS."""
    folder = ROOT / "public/scenarios/hollis"
    site = json.loads((folder / "site.json").read_bytes())
    ny, nx = site["ny"], site["nx"]
    grid = gzip.decompress((folder / "grid.gz").read_bytes())
    size = nx * ny
    footprints = np.frombuffer(grid, dtype="<u2", count=size, offset=2 * size)
    blocks = np.frombuffer(grid, dtype="<u2", count=size, offset=4 * size)
    rows, roofs, ground, items = defaultdict(list), defaultdict(set), defaultdict(set), {}
    for feature in features:
        item = feature["properties"]
        cell = item["cell"]
        assert 0 <= cell < size and cell not in items and cell == feature["id"]
        assert blocks[cell] == item["block"] and 0 < item["share"] <= 1
        items[cell] = item
        rows[(item["block"], item["practice"])].append(item)
        kind = item["layer"].split("_")[1].lower()
        if kind in {"blue", "green"}:
            assert footprints[cell] > 0
            roofs[footprints[cell]].add(cell)
        else:
            ground[kind].add(divmod(cell, nx))

    def verify_group(kind, cells):
        key = f"{kind}-{min(cells)}"
        for cell in cells:
            assert items[cell]["survey_group"] == key
            assert items[cell]["group_cells"] == len(cells)

    for cells in roofs.values():
        verify_group("roof", cells)
    patches = 0
    for kind, todo in ground.items():
        while todo:
            stack = [todo.pop()]
            patch = set()
            while stack:
                r, c = stack.pop()
                patch.add(r * nx + c)
                for pair in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
                    if pair in todo:
                        stack.append(pair)
                        todo.remove(pair)
            verify_group(kind, patch)
            patches += 1
    for row in schedule:
        part = rows.pop((int(row["block"]), row["practice"]))
        assert len(part) == int(row["cells"])
        assert len({p["survey_group"] for p in part}) == int(row["survey_groups"])
        assert sum(p["group_cells"] == 1 for p in part) == int(row["isolated_cells"])
        assert sum(p["share"] < 1 for p in part) == int(row["partial_cells"])
    assert not rows
    print("Survey groups verified", len(roofs), "footprints and", patches, "patches")


def check_register(base, features, records, to_xy):
    """A reference point must fall at the centre of a real cell of this group."""
    with base.with_suffix(".sites.csv").open(encoding="utf-8-sig", newline="") as stream:
        register = list(csv.DictReader(stream))
    groups = defaultdict(list)
    centres = {}
    for f, (_, points) in zip(features, records, strict=True):
        item = f["properties"]
        groups[(item["survey_group"], item["practice"])].append(item)
        centres[int(item["cell"])] = np.mean(np.array(points[:-1]), axis=0)
    assert len(register) == len(groups) and len(register) > 0
    areas = defaultdict(int)
    for row in register:
        key = row["survey_group"], row["practice"]
        entries = groups.pop(key)
        assert all(e["drawing"] == row["drawing"] for e in entries)
        assert len(entries) == int(row["practice_cells"])
        assert all(int(e["group_cells"]) == int(row["group_cells"]) for e in entries)
        areas[key[0]] += len(entries)
        assert int(row["partial_cells"]) == sum(e["share"] < 1 for e in entries)
        assert set(row["layers"].split(" | ")) == {e["layer"] for e in entries}
        assert {int(v) for v in row["blocks"].split(" | ")} == {e["block"] for e in entries}
        cell = int(row["reference_cell"])
        assert cell == min(e["cell"] for e in entries)
        centre = centres[cell]
        assert row["crs"] == "EPSG:26918"
        stated = (float(row["easting_m"]), float(row["northing_m"]))
        projected = to_xy.transform(float(row["longitude"]), float(row["latitude"]))
        assert np.linalg.norm(centre - stated) < 0.001
        assert np.linalg.norm(centre - projected) < 0.002
        assert all(e["unit"] == row["unit"] for e in entries)
        assert row["checks"].strip() and not any(row[k] for k in (
            "access_and_permission", "maintenance_plan", "review_status", "field_notes"
        ))
        for column in (
            "quantity", "storage_m3", "outlet_l_s", "extra_trunk_m3_s",
            "capital_low_usd", "capital_mid_usd", "capital_high_usd",
            "annual_low_usd", "annual_mid_usd", "annual_high_usd",
        ):
            value = sum(e[column] for e in entries)
            assert abs(value - float(row[column])) <= 0.000001 * (1 + len(entries))
    assert not groups
    for row in register:
        assert areas[row["survey_group"]] == int(row["group_cells"])
    print("Field register", len(areas), "groups,", len(register), "priced work rows")


def check_run_table(base, drawing, schedule):
    """Crosswalk a saved report to its fixed-scope runs. No names or addresses."""
    with base.with_suffix(".runs.csv").open(encoding="utf-8-sig", newline="") as stream:
        outputs = list(csv.DictReader(stream))
    assert outputs and all(r["drawing"] == drawing for r in outputs)
    assert len(outputs) == len({r["event_id"] for r in outputs})
    assert len({r["source"] for r in outputs}) == len({r["plan"] for r in outputs}) == 1
    plan = outputs[0]["plan"]
    if plan == "edited":
        assert len(outputs) == 1 and outputs[0]["source"] in {"GPU", "Worker"}
    else:
        records = json.loads((ROOT / "results/suite.json").read_bytes())["models"]
        models = {(r["storm"], r["plan"]): r for r in records}
        assert {r["event_id"] for r in outputs} == {s for s, k in models if k == plan}
        expected = json.loads((ROOT / "results/fieldwork.json").read_bytes())[plan]["drawing"]
        assert drawing == expected
    recorded = json.loads((ROOT / "public/scenarios/hollis/storms.json").read_bytes())
    windows = {e["id"]: e for e in recorded}
    site = json.loads((ROOT / "public/scenarios/hollis/site.json").read_bytes())
    sensors = [s["name"] for s in site["sensors"]]
    assert len({r["street"] for r in outputs}) == 1
    station = sensors.index(outputs[0]["street"])
    for r in outputs:
        event = r["event_id"]
        assert abs(float(r["threshold_m"]) - 0.3048) < 1e-12
        if event in windows:
            w = windows[event]
            assert int(r["minutes"]) == len(w["rain"])
            assert r["event_type"] == w["kind"]
            assert abs(float(r["rainfall_mm"]) - w["mm"]) < 1e-6
            obs = w["observations"][station]
            if obs is None:
                assert not r["measured_peak_m"]
            else:
                assert abs(float(r["measured_peak_m"]) - obs["peakIn"] * 0.0254) < 1e-8
            for start, stop in (("window_start_utc", "window_end_utc"), ("start_new_york", "end_new_york")):
                t = datetime.fromisoformat(r[start].replace("Z", "+00:00"))
                end = datetime.fromisoformat(r[stop].replace("Z", "+00:00"))
                assert t == datetime.fromisoformat(w["start"].replace("Z", "+00:00"))
                assert (end - t).total_seconds() == 60 * len(w["rain"])
        else:
            assert r["event_type"] == "design" and not r["window_start_utc"]
            assert not r["measured_peak_m"]
        for case in ("low", "mid", "high"):
            for prefix in ("capital", "annual"):
                key = f"{prefix}_{case}_usd"
                assert abs(sum(float(item[key]) for item in schedule) - float(r[key])) < 0.01
            reduction = float(r["peak_cut_m3"])
            unit = reduction * 1e6 / float(r[f"capital_{case}_usd"])
            assert abs(unit - float(r[f"peak_cut_per_million_{case}_m3"])) < 1e-8
        assert abs(float(r["baseline_m3_h"]) - float(r["plan_m3_h"]) - float(r["cut_m3_h"])) < 1e-7
        assert abs(float(r["baseline_peak_m3"]) - float(r["plan_peak_m3"]) - reduction) < 1e-7
        if r["avoided_usd"]:
            saved = float(r["change_at_first_contact_usd"]) + float(r["remaining_depth_effect_usd"])
            assert abs(saved - float(r["avoided_usd"])) < 0.001
        if plan != "edited":
            a, b = models[(event, "base")], models[(event, plan)]
            assert r["source"] == "Reference" and int(r["mesh_m"]) == a["dx"] == b["dx"]
            for pref, model in (("baseline", a), ("plan", b)):
                assert float(r[pref + "_peak_m3"]) == model["kpi"]["harmful"]
                assert float(r[pref + "_peak_m"]) == model["deepest"][station]
                assert int(r[pref + "_peak_minute"]) == model["peakMinute"]
                assert int(r["minutes"]) == model["window"]["minutes"]
                assert float(r[pref + "_m3_h"]) == model["window"]["volumeHours"]
                assert int(r[pref + "_residential"]) == model["kpi"]["residential"]
                assert int(r[pref + "_basement_proxy"]) == model["kpi"]["basements"]
            assert float(r["cut_at_baseline_peak_m3"]) == b["window"]["atBasePeak"]
            assert float(r["cut_at_plan_peak_m3"]) == b["window"]["atPlanPeak"]
            assert float(r["largest_increase_m3"]) == b["window"]["largestIncrease"]
            minute = b["window"]["increaseMinute"]
            assert r["increase_minute"] == ("" if minute is None else str(minute))
            for field, item in (("avoided_usd", "damage"), ("change_at_first_contact_usd", "firstContact")):
                expected = a["impact"][item][1] - b["impact"][item][1]
                assert abs(float(r[field]) - expected) < 0.0001
            change = b["impact"]["paired"]["residential"]
            assert int(r["residential_no_longer_exposed"]) == change["dropped"]
            assert int(r["residential_newly_exposed"]) == change["added"]
    print("Checked report register", plan, len(outputs), "evaluations")


def check(base):
    data = json.loads(base.with_suffix(".geojson").read_bytes())
    with base.with_suffix(".csv").open(encoding="utf-8-sig", newline="") as f:
        schedule = list(csv.DictReader(f))
    assert schedule and all(row["drawing"] == data["name"] for row in schedule)
    records = read_dxf(base.with_suffix(".dxf"))
    features = data["features"]
    assert len(records) == len(features) == sum(int(row["cells"]) for row in schedule)
    survey_groups(features, schedule)
    to_xy = Transformer.from_crs(4326, 26918, always_xy=True)
    check_register(base, features, records, to_xy)
    if base.with_suffix(".runs.csv").is_file():
        check_run_table(base, data["name"], schedule)
    worst = 0
    for feature, (layer, vertices) in zip(features, records, strict=True):
        assert layer == feature["properties"]["layer"]
        polygon = shape(feature["geometry"])
        assert polygon.is_valid and polygon.exterior.is_ccw
        assert np.array_equal(vertices[0], vertices[-1])
        projected = np.array(to_xy.transform(*polygon.exterior.xy)).T
        residuals = np.linalg.norm(projected - vertices, axis=1)
        worst = max(worst, float(residuals.max()))
    assert worst < 0.002
    for field in (
        "capital_mid_usd",
        "annual_mid_usd",
        "storage_m3",
        "extra_trunk_m3_s",
    ):
        actual = sum(feature["properties"][field] for feature in features)
        scheduled = sum(float(row[field]) for row in schedule)
        assert abs(actual - scheduled) < 0.01
    print(
        "GDAL check passed", data["name"], len(records), "cells", round(worst, 8), "m"
    )


if __name__ == "__main__":
    check(BASE)
