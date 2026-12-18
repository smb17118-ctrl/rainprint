"""Delineate a contributing area before choosing the four-metre hydraulic mesh."""

import heapq
import math

import numpy as np
import rasterio
from cache import RAW
from observations import RESULTS, fetch, save
from pyproj import Transformer
from rasterio.windows import Window
from terrain import tiles

to_xy = Transformer.from_crs(4326, 26918, always_xy=True).transform
to_ll = Transformer.from_crs(26918, 4326, always_xy=True).transform
COARSE = 8
SCAN = (600000, 4502400, 609600, 4512000)
ORIGIN_PAD = 320


def elevation(bounds):
    """One native lidar sample per square metre. Keep one copy of overlaps."""
    w, s, e, n = bounds
    pixels = np.full((n - s, e - w), np.nan, dtype=np.float32)
    for path in tiles():
        with rasterio.open(path) as src:
            assert src.crs.to_epsg() == 26918 and np.allclose(src.res, (1.0, 1.0))
            left, bottom, right, top = [round(v) for v in src.bounds]
            x1 = max(w, left)
            x2 = min(e, right)
            y1 = max(s, bottom)
            y2 = min(n, top)
            if x2 <= x1 or y2 <= y1:
                continue
            data = src.read(1, window=Window(x1 - left, top - y2, x2 - x1, y2 - y1))
            data[data == src.nodata] = np.nan
            view = pixels[n - y2 : n - y1, x1 - w : x2 - w]
            np.copyto(view, data, where=np.isfinite(data))
    assert np.all(np.isfinite(pixels)), "missing elevations"
    return pixels


def pool(values, step, op=np.mean):
    height, width = values.shape
    return op(values.reshape(height // step, step, width // step, step), axis=(1, 3))


def basin(plane, seed):
    """Priority flood with the local sag and exterior as outlets.

    Fill secondary depressions just enough to spill. A tiny increment defines
    descending paths across flats. Trace D8 (diagonals cost sqrt(2)) downhill.
    """
    _ny, nx = plane.shape
    bed = plane.astype(float).ravel()
    seen = seed.copy()
    seen[0, :] = seen[-1, :] = seen[:, 0] = seen[:, -1] = True
    seen = seen.ravel()
    initial = seen.copy()
    queue = [(bed[i], int(i)) for i in np.flatnonzero(seen)]
    heapq.heapify(queue)
    steps = [dy * nx + dx for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy]
    while queue:
        h, i = heapq.heappop(queue)
        for step in steps:
            k = i + step
            if k <= 0 or k >= len(seen) or seen[k]:
                continue
            seen[k] = True
            filled = max(bed[k], h + 1e-6)
            bed[k] = filled
            heapq.heappush(queue, (filled, k))
    bed = bed.reshape(plane.shape)
    best = np.zeros_like(bed)
    self_index = np.arange(plane.size, dtype=np.int32).reshape(plane.shape)
    dest = self_index.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dx == dy == 0:
                continue
            slope = (bed - np.roll(bed, (-dy, -dx), axis=(0, 1))) / math.hypot(dx, dy)
            take = slope > best
            dest[take] = self_index[take] + dy * nx + dx
            best[take] = slope[take]
    dest = dest.ravel()
    dest[initial] = self_index.ravel()[initial]
    for _ in range(math.ceil(math.log2(plane.size))):
        dest = dest[dest]
    return seed.ravel()[dest].reshape(plane.shape), bed - plane


def interior(bounds, x, y):
    w, s, e, n = bounds
    return (x >= w) & (x < e) & (y > s) & (y <= n)


def choose(sensors):
    xs, ys = to_xy([float(i["longitude"]) for i in sensors], [float(i["latitude"]) for i in sensors])
    w, _, _, n = SCAN
    cached = RAW / "coarse8.npy"
    z = pool(elevation(SCAN), COARSE)
    np.save(cached, z)
    yy, xx = np.indices(z.shape)
    x = w + (xx + 0.5) * COARSE
    y = n - (yy + 0.5) * COARSE
    distance = np.hypot(x - xs[0], y - ys[0])
    target = distance <= 24
    area, fill = basin(z, target)
    cx = x[area]
    cy = y[area]
    # Try complete inclusion first, then cut at most 1.25% from each tail.
    selected = None
    for step in (4, 5, 6):
        unit = step * 8
        for trim in (0, 0.0025, 0.005, 0.01, 0.0125):
            loX = min(np.quantile(cx, trim) - 32, min(xs) - ORIGIN_PAD)
            hiX = max(np.quantile(cx, 1 - trim) + 32, max(xs) + ORIGIN_PAD)
            loY = min(np.quantile(cy, trim) - 32, min(ys) - ORIGIN_PAD)
            hiY = max(np.quantile(cy, 1 - trim) + 32, max(ys) + ORIGIN_PAD)
            bounds = [
                math.floor(loX / unit) * unit,
                math.floor(loY / unit) * unit,
                math.ceil(hiX / unit) * unit,
                math.ceil(hiY / unit) * unit,
            ]
            L, B, R, T = bounds
            if max(R - L, T - B) <= 1024 * step and interior(bounds, cx, cy).mean() >= 0.95:
                selected = bounds
                break
        if selected:
            break
    if not selected:
        raise RuntimeError("Catchment larger than available domain")
    extent = [float(cx.min()), float(cy.min()), float(cx.max()), float(cy.max())]
    print(
        "bounds", selected, "step", step, "area (km2)", area.sum() * COARSE**2 / 1e6, "extent", extent
    )
    print("sensors", xs, ys)
    print("height", z[target].min(), z[target].max(), "max fill", fill[area].max())
    print("min margins", [min(x - L, R - x, y - B, T - y) for x, y in zip(xs, ys)])
    np.savez_compressed(RAW / "basin.npz", area=area, fill=fill.astype("float32"))
    result = {
        "method": "Eight-neighbour priority flood with exterior outlets and a retained street sag, then steepest D8 descent",
        "crs": "EPSG:26918",
        "vertical": "NAVD88 metres",
        "sourceResolutionM": 1,
        "scanBounds": list(SCAN),
        "scanCellM": COARSE,
        "outletRadiusM": 24,
        "catchmentCells": int(area.sum()),
        "catchmentM2": int(area.sum()) * COARSE**2,
        "catchmentBounds": extent,
        "touchesScanEdge": bool(np.any(area[1:-1, [1, -2]]) or np.any(area[[1, -2], 1:-1])),
        "insideCells": int(interior(selected, cx, cy).sum()),
        "included": float(interior(selected, cx, cy).mean()),
        "sensorMarginsM": [round(min(x - L, R - x, y - B, T - y), 2) for x, y in zip(xs, ys)],
        "bounds": selected,
        "dx": step,
        "nx": (R - L) // step,
        "ny": (T - B) // step,
    }
    assert result["included"] >= 0.95 and min(result["sensorMarginsM"]) >= 300
    save(RESULTS / "domain.json", result)
    return result


if __name__ == "__main__":
    choose(fetch()[0])
