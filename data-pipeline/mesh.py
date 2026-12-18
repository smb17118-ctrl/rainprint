"""Build a north-up hydraulic grid and a separate, compact vector massing model."""

import gzip
import json
import math
from collections import Counter, defaultdict

import numpy as np
import shapely
from cache import RAW
from city import city
from domain import COARSE, SCAN, basin, elevation, interior, pool, to_ll, to_xy
from observations import IDS, RESULTS, SITE, fetch, save
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.geometry import box, shape

FOOT = 0.3048
NAMES = [
    "183rd St / 90th Ave",
    "184th St / 91st Ave",
    "Liberty Ave / 183rd St",
    "Woodhull Ave / 193rd St",
]
YARD, ROOF, STREET, PAVED, PARK, TRACK = range(6)


def proj(row):
    return shapely.transform(shape(row["the_geom"]), to_xy, interleaved=False)


def zipped(file, data):
    file.write_bytes(gzip.compress(data, compresslevel=7, mtime=0))


def serialise(file, items):
    zipped(file, json.dumps(items, separators=(",", ":"), allow_nan=False).encode("utf-8"))


def sample_streets(data, w, n, dx, nx, ny):
    """Lengths are accumulated with a midpoint quadrature at most 1 m long."""
    lengths = np.zeros(nx * ny, dtype=np.float64)
    labels = []
    lines = []
    for row in data:
        if row["rw_type"] not in ["1", "2", "3", "4", "9", "10", "13"]:
            continue
        road = proj(row)
        for line in road.geoms:
            length = line.length
            if length < 1:
                continue
            count = math.ceil(length)
            t = (np.arange(count) + 0.5) / count
            xy = shapely.get_coordinates(shapely.line_interpolate_point(line, t, normalized=True))
            xs = np.floor((xy[:, 0] - w) / dx).astype(int)
            ys = np.floor((n - xy[:, 1]) / dx).astype(int)
            inside = (xs >= 0) & (xs < nx) & (ys >= 0) & (ys < ny)
            if not inside.any():
                continue
            idx = ys[inside] * nx + xs[inside]
            np.add.at(lengths, idx, length / count)
            name = row.get("full_street_name", "Street")
            lines.append((name, line))
            if length >= 36:
                mid = xy[count // 2]
                direction = xy[-1] - xy[0]
                labels.append(
                    [
                        name,
                        round(mid[0] - w),
                        round(n - mid[1]),
                        round(math.degrees(math.atan2(-direction[1], direction[0]))),
                        round(length),
                    ]
                )
    return lengths.reshape(ny, nx), labels, lines


def rail_checks(lines, rails, dem, w, n):
    """Check DTM profiles at street/rail intersections without changing grades."""
    tree = shapely.STRtree(rails)
    points = defaultdict(list)
    for name, line in lines:
        hit = tree.query(line, predicate="intersects")
        for k in hit:
            overlap = line.intersection(rails[k])
            if overlap.is_empty:
                continue
            center = overlap.centroid
            if 20 < center.x - w < dem.shape[1] - 20 and 20 < n - center.y < dem.shape[0] - 20:
                points[name].append((center, line))
    checks = []
    for name, group in sorted(points.items()):
        middle = sorted(group, key=lambda p: p[0].y)[len(group) // 2]
        p, line = middle
        d = line.project(p)
        coords = [line.interpolate(min(line.length, max(0, d + off))) for off in range(-20, 21, 4)]
        profile = [round(float(dem[int(n - q.y), int(q.x - w)]), 2) for q in coords]
        checks.append(
            {
                "street": name,
                "xy": [round(p.x), round(p.y)],
                "crossingCount": len(group),
                "gradeProfileM": profile,
                "spanM": round(coords[0].distance(coords[-1]), 1),
                "centerRiseM": round(profile[5] - max(profile[0], profile[-1]), 2),
            }
        )
        # A short transect misses wide rail yards. Look for grade jumps along all
        # mapped segments of this street out to either approach, 125 m away.
        jumps = []
        values = []
        for street, segment in lines:
            if street != name or segment.distance(p) > 125:
                continue
            previous = None
            for d in np.arange(0, segment.length, 1.0):
                q = segment.interpolate(d)
                if q.distance(p) > 125:
                    continue
                if previous is not None:
                    jumps.append(abs(float(dem[int(n - q.y), int(q.x - w)]) - previous))
                previous = float(dem[int(n - q.y), int(q.x - w)])
                values.append(previous)
        checks[-1]["approachMinM"] = round(min(values), 2)
        checks[-1]["approachMaxM"] = round(max(values), 2)
        checks[-1]["maxStepM"] = round(max(jumps), 2)
    return checks


def condition_183rd(checks, lines, dem, w, n, width):
    """Restore the street below the LIRR deck, constrained by the mapped street.

    NYC DDC project HWQ1027 identifies this as an underpass. Interpolate only
    across the two discontinuities in the observed centreline profile.
    """
    check = next(item for item in checks if item["street"] == "183 ST")
    origin = shapely.Point(*check["xy"])
    segments = [line for name, line in lines if name == "183 ST" and line.distance(origin) < 120]
    points = []
    for line in segments:
        for d in np.arange(0, line.length, 0.5):
            p = line.interpolate(d)
            if p.distance(origin) < 105:
                points.append([p.x, p.y])
    points = np.array(sorted(points, key=lambda pt: pt[1]))
    col = (points[:, 0] - w).astype(int)
    row = (n - points[:, 1]).astype(int)
    profile = dem[row, col].copy()
    a = int(np.argmax(np.diff(profile)))
    b = int(np.argmin(np.diff(profile))) + 1
    if not (a < b and profile[a + 1] - profile[a] > 2 and profile[b - 1] - profile[b] > 2):
        raise ValueError("Recheck 183rd Street approaches against new source")
    # Sample just clear of both return walls. Limit lowering to the carriageway.
    a = max(0, a - 5)
    b = min(len(points) - 1, b + 5)
    grade = np.interp(points[:, 1], points[[a, b], 1], profile[[a, b]])
    lo, hi = col.min() - 10, col.max() + 11
    top, base = row.min() - 10, row.max() + 11
    tile = dem[top:base, lo:hi]
    r, c = np.indices(tile.shape)
    distance, near = cKDTree(points).query(np.stack([w + lo + c + 0.5, n - top - r - 0.5], axis=-1))
    select = (distance <= width / 2) & (near >= a) & (near <= b) & (tile > grade[near])
    tile[select] = grade[near[select]]
    check["underpass"] = {
        "method": "Linear interpolation between measured approaches, inside the CSCL width",
        "source": "https://www.nyc.gov/html/ddc/downloads/pdf/brochures/Hwq1027.pdf",
        "widthM": round(width, 2),
        "lengthM": round(float(np.linalg.norm(points[b] - points[a])), 2),
        "approachZ": [round(float(profile[i]), 2) for i in [a, b]],
        "beforeMaxM": round(float(profile[a:b].max()), 2),
        "afterMaxM": round(float(dem[row[a:b], col[a:b]].max()), 2),
        "changedM2": int(select.sum()),
    }
    assert check["underpass"]["afterMaxM"] < max(profile[a], profile[b]) + 0.2


def build(domain):
    w, s, e, n = domain["bounds"]
    dx, nx, ny = domain["dx"], domain["nx"], domain["ny"]
    bounds = box(w, s, e, n)
    data = city(domain["bounds"])
    dem = elevation(domain["bounds"])

    def raster(shapes, step=dx, kind=np.uint8):
        shapes = list(shapes)
        dims = ((n - s) // step, (e - w) // step)
        if not shapes:
            return np.zeros(dims, dtype=kind)
        return rasterize(shapes, out_shape=dims, transform=from_origin(w, n, step, step), dtype=kind)

    def compact(xy):
        return np.rint((np.asarray(xy) - [w, n]) * [4, -4]).astype(int).ravel().tolist()

    def index(x, y):
        return int((n - y) // dx) * nx + int((x - w) // dx)

    # Voronoi assignment of open space to the closest published tax-lot point.
    lots = {int(float(l["bbl"])): l for l in data["lots"]}
    lx, ly = to_xy(
        [float(v["longitude"]) for v in lots.values()], [float(v["latitude"]) for v in lots.values()]
    )
    tree = cKDTree(np.c_[lx, ly])
    yy, xx = np.indices((ny, nx))
    X = w + (xx + 0.5) * dx
    Y = n - (yy + 0.5) * dx
    distance, idx = tree.query(np.stack([X, Y], axis=-1))
    blocks = np.array([int(l["block"]) for l in lots.values()])[idx]
    land = np.array([int(l.get("landuse", 0)) for l in lots.values()])[idx]
    cover = np.full((ny, nx), YARD, dtype="uint8")
    cover[(distance < 60) & np.isin(land, [5, 6, 7, 10])] = PAVED
    parks = raster([(proj(r), 1) for r in data["parks"] if r.get("retired", "False") == "False"])
    cover[(parks > 0) | ((distance < 60) & (land == 9))] = PARK
    tracks = [
        proj(r) for r in data["rail"] if r["sub_code"] in ("240000", "240010", "241000", "242000")
    ]
    cover[raster([(l.buffer(1.8), 1) for l in tracks]) > 0] = TRACK
    lengths, labels, roadlines = sample_streets(data["streets"], w, n, dx, nx, ny)
    checks = rail_checks(roadlines, tracks, dem, w, n)
    crossing = next(item for item in checks if item["street"] == "183 ST")
    nearest = min(
        (r for r in data["streets"] if r.get("full_street_name") == "183 ST"),
        key=lambda r: proj(r).distance(shapely.Point(*crossing["xy"])),
    )
    condition_183rd(checks, roadlines, dem, w, n, float(nearest["streetwidth"]) * FOOT)
    # Repeat delineation with the actual underpass open. The original search
    # rectangle is retained so downsampling or grade edits cannot hide clipping.
    conditioned = np.load(RAW / "coarse8.npy")
    west = (w - SCAN[0]) // COARSE
    north = (SCAN[3] - n) // COARSE
    conditioned[north : north + (n - s) // COARSE, west : west + (e - w) // COARSE] = pool(dem, COARSE)
    yy0, xx0 = np.indices(conditioned.shape)
    x0 = SCAN[0] + (xx0 + 0.5) * COARSE
    y0 = SCAN[3] - (yy0 + 0.5) * COARSE
    sensor = fetch()[0][0]
    sx, sy = to_xy(float(sensor["longitude"]), float(sensor["latitude"]))
    extent, _ = basin(conditioned, np.hypot(x0 - sx, y0 - sy) <= domain["outletRadiusM"])
    domain["conditionedCells"] = int(extent.sum())
    domain["conditionedIncluded"] = float(interior(domain["bounds"], x0[extent], y0[extent]).mean())
    assert domain["conditionedIncluded"] >= 0.95
    save(RESULTS / "domain.json", domain)
    local = extent[north : north + (n - s) // COARSE, west : west + (e - w) // COARSE]
    zipped(SITE / "catchment.gz", local.astype("uint8").tobytes())
    ground = pool(dem, dx)
    pavement = raster([(proj(r), 1) for r in data["pavement"]], step=1)
    fraction = pool(pavement, dx)
    roads = (fraction >= 0.40) | (lengths > 0.5)
    cover[ndimage.binary_dilation(roads) & (cover == YARD)] = PAVED
    cover[roads] = STREET
    # Resolve paved gutters below curb level without lowering whole non-road cells.
    roadZ = pool(np.where(pavement, dem, np.inf), dx, np.min)
    ground[roads] = np.minimum(ground[roads], roadZ[roads])
    zmin = math.floor(float(ground.min()))
    save(RESULTS / "crossings.json", checks)
    print("road-rail transects", len(checks), flush=True)

    shapes = []
    footprints = []
    unresolved = fallback = 0
    for b in data["buildings"]:
        if b["feature_code"] not in ("2100", "5110", "1004", "1006"):
            continue
        geom = proj(b)
        if not bounds.intersects(geom):
            continue
        if not geom.is_valid:
            geom = shapely.make_valid(geom)
        if not bounds.contains(geom):
            geom = geom.intersection(bounds)
        lot = lots.get(int(float(b.get("mappluto_bbl", 0)))) or lots.get(
            int(float(b.get("base_bbl", 0)))
        )
        if not lot:
            unresolved += 1
        lot = lot or {}
        main = b["feature_code"] == "2100"
        residential = main and float(lot.get("unitsres", 0)) > 0
        basement = residential and lot.get("bsmtcode") in ["2", "4"]
        flags = int(main) + 2 * int(residential) + 4 * int(basement)
        height = float(b.get("height_roof", 0)) * FOOT
        if height <= 0:
            fallback += 1
            height = 3 * max(1, float(lot.get("numfloors", 2))) if main else 3
        for poly in shapely.get_parts(geom):
            if poly.geom_type != "Polygon" or poly.area < 4:
                continue
            center = poly.representative_point()
            cell = index(center.x, center.y)
            block = int(lot.get("block", blocks.flat[cell]))
            base = float(ground.flat[cell])
            simple = poly.simplify(0.34, preserve_topology=True)
            ring = compact(simple.exterior.coords[:-1])
            holes = [compact(h.coords[:-1]) for h in simple.interiors if len(h.coords) >= 4]
            footprints.append(
                [
                    flags,
                    round(height * 10),
                    round((base - zmin) * 100),
                    round(poly.area),
                    block,
                    ring,
                    holes,
                ]
            )
            shapes.append((poly, len(footprints)))
    assert len(footprints) < 65535
    labels1 = raster(shapes, step=1, kind=np.uint16)
    coverage = pool(labels1 > 0, dx)
    building = labels1[dx // 2 :: dx, dx // 2 :: dx].copy()
    missing = (building == 0) & (coverage >= 0.5)
    building[missing] = pool(labels1, dx, np.max)[missing]
    building[coverage < 0.40] = 0
    building[(fraction >= 0.5) | (lengths > 0.5)] = 0
    covers = building > 0
    cover[covers] = ROOF
    blockIndex = np.asarray([0] + [b[4] for b in footprints])
    blocks[covers] = blockIndex[building[covers]]
    print("footprints", len(footprints), "roof cells", int(covers.sum()), flush=True)

    # Allow for survey/rounding offsets. Use a paved cell within 8 m if possible.
    street_idx = np.flatnonzero((cover == STREET) | (cover == PAVED))
    street_tree = cKDTree(np.c_[X.ravel()[street_idx], Y.ravel()[street_idx]])

    def snap(x, y):
        d, k = street_tree.query([x, y])
        if d <= 8:
            return int(street_idx[k])
        return index(x, y)

    inlets = np.zeros_like(cover)
    shifts = []
    for inlet in data["inlets"]:
        p = proj(inlet)
        if not bounds.contains(p):
            continue
        k = snap(p.x, p.y)
        if building.flat[k] > 0:
            _, j = street_tree.query([p.x, p.y])
            k = int(street_idx[j])
        shifts.append(math.hypot(X.flat[k] - p.x, Y.flat[k] - p.y))
        inlets.flat[k] += 1
    existing = []
    for layer in ["gi", "regulated", "medians"]:
        for asset in data[layer]:
            if not asset["status"].startswith("Constructed"):
                continue
            p = proj(asset).centroid
            if not bounds.contains(p):
                continue
            kind = asset["asset_type"]
            a = float(asset.get("asset_area", 0)) * FOOT**2
            date = asset.get("constructed_date", asset.get("constructe", ""))[:10]
            cell = index(p.x, p.y) if "Roof" in kind else snap(p.x, p.y)
            existing.append([cell, kind, round(a, 2), date])

    sensors = []
    for i, row in enumerate(fetch()[0]):
        lon, lat = float(row["longitude"]), float(row["latitude"])
        x, y = to_xy(lon, lat)
        offset = float(row["lowest_point_height_delta_inches"])
        # Match the reported depth by subtracting the surveyed elevation offset
        # from the simulated depth at the lowest nearby road cell.
        near = (cover == STREET) & (np.hypot(X - x, Y - y) <= 12)
        k = int(np.argmin(np.where(near, ground, np.inf)))
        assert near.flat[k]
        sensors.append(
            {
                "id": IDS[i],
                "name": NAMES[i],
                "lat": lat,
                "lon": lon,
                "x": round(x - w, 2),
                "y": round(n - y, 2),
                "offsetIn": offset,
                "cell": k,
                "sampleDistanceM": round(math.hypot(X.flat[k] - x, Y.flat[k] - y), 2),
                "streetZ": round(float(ground.flat[k]), 3),
                "sensorGroundZ": round(float(dem[int(n - y), int(x - w)]), 3),
            }
        )
    assert np.isfinite(ground).all()

    def u16(values):
        assert values.min() >= 0 and values.max() < 65536
        return np.rint(values).astype("<u2").tobytes()

    raw = (
        u16((ground - zmin) * 1000)
        + u16(building)
        + u16(blocks)
        + u16(lengths * 100)
        + cover.tobytes()
        + inlets.tobytes()
    )
    zipped(SITE / "grid.gz", raw)
    serialise(SITE / "buildings.gz", footprints)
    serialise(SITE / "streets.gz", labels)
    save(
        SITE / "site.json",
        {
            "id": "hollis",
            "nx": nx,
            "ny": ny,
            "dx": dx,
            "bounds": domain["bounds"],
            "floor": zmin,
            "sensors": sensors,
            "existing": existing,
            "crs": domain["crs"],
            "lonLatCorners": [to_ll(x, y) for x, y in [(w, n), (e, n), (w, s), (e, s)]],
        },
    )
    counts = Counter(cover.ravel().tolist())
    report = {
        "buildingPolygons": len(footprints),
        "mainBuildings": sum(b[0] & 1 for b in footprints),
        "residential": sum(bool(b[0] & 2) for b in footprints),
        "belowGrade": sum(bool(b[0] & 4) for b in footprints),
        "unlinked": unresolved,
        "estimatedHeight": fallback,
        "rasterizedBuildings": len(np.unique(building)) - 1,
        "lotsQueried": len(lots),
        "blockCount": len(np.unique(blocks)),
        "inlets": int(inlets.sum()),
        "inletCells": int((inlets > 0).sum()),
        "inletSnapP95M": round(float(np.percentile(shifts, 95)), 2),
        "centerlineM": round(lengths.sum(), 1),
        "giConstructed": len(existing),
        "giUnquantified": sum(a[2] <= 0 for a in existing),
        "coverCells": {
            k: counts[i] for i, k in enumerate(("yard", "roof", "street", "paved", "park", "rail"))
        },
        "minZ": round(float(ground.min()), 3),
        "maxZ": round(float(ground.max()), 3),
        "sensors": sensors,
        "footprintAreaM2": round(sum(b[3] for b in footprints)),
        "rasterRoofM2": int(covers.sum()) * dx**2,
        "crossings": len(checks),
    }
    print(report)
    save(RESULTS / "inventory.json", report)


if __name__ == "__main__":
    build(json.loads((RESULTS / "domain.json").read_bytes()))
