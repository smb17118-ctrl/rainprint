"""Export coordinate controls. Verify every possible corner against PROJ."""

import json

import numpy as np
from observations import RESULTS, SITE, save
from pyproj import Transformer


def basis(x):
    return (2 * (x - 0.5) * (x - 1), 4 * x * (1 - x), 2 * x * (x - 0.5))


def control_points():
    site = json.loads((SITE / "site.json").read_bytes())
    west, south, east, north = site["bounds"]
    nx, ny, dx = (site[key] for key in ("nx", "ny", "dx"))
    assert nx * dx == east - west and ny * dx == north - south
    to_ll = Transformer.from_crs(site["crs"], 4326, always_xy=True)
    to_xy = Transformer.from_crs(4326, site["crs"], always_xy=True)
    knots = [0, 0.5, 1]
    coords = [
        to_ll.transform(west + u * nx * dx, north - v * ny * dx)
        for v in knots
        for u in knots
    ]
    x, y = np.meshgrid(np.arange(nx + 1, dtype=float), np.arange(ny + 1, dtype=float))
    a, b = basis(x / nx), basis(y / ny)
    lon = np.zeros_like(x)
    lat = np.zeros_like(y)
    for j in range(3):
        for i in range(3):
            u, v = coords[j * 3 + i]
            weight = a[i] * b[j]
            lon += weight * u
            lat += weight * v
    e, n = to_xy.transform(np.round(lon, 8), np.round(lat, 8))
    err = np.hypot(e - west - x * dx, north - n - y * dx)
    assert err.max() < 0.002
    result = {
        "source": site["crs"],
        "target": "OGC:CRS84",
        "bounds": site["bounds"],
        "points": coords,
        "vertices": int(err.size),
        "maxRoundTripM": round(float(err.max()), 8),
        "note": "Interpolation at 8 decimals relative to the selected PROJ transform. This does not test survey accuracy or datum shifts.",
    }
    save(RESULTS / "registration.json", result)
    print("Verified export grid", err.size, result["maxRoundTripM"])


if __name__ == "__main__":
    control_points()
