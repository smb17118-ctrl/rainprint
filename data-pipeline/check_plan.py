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
