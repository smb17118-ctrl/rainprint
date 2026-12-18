"""Read the browser's CAD output with the existing GDAL DXF driver.

On Windows the Rasterio wheel includes the GDAL library. Otherwise run the
same check against the installed GDAL shared object. No data is downloaded.
"""

import csv
import ctypes as ct
import ctypes.util
import json
import sys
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


def check(base):
    data = json.loads(base.with_suffix(".geojson").read_bytes())
    with base.with_suffix(".csv").open(encoding="utf-8-sig", newline="") as f:
        schedule = list(csv.DictReader(f))
    assert schedule and all(row["drawing"] == data["name"] for row in schedule)
    records = read_dxf(base.with_suffix(".dxf"))
    features = data["features"]
    assert len(records) == len(features) == sum(int(row["cells"]) for row in schedule)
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
