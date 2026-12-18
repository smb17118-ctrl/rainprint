"""Independent forcing at the block and irregular-profile QC observations, all in UTC."""

import csv
import gzip
import itertools
import json
import math
from datetime import UTC, datetime, timedelta

import rasterio
from cache import RAW, download
from observations import DATES, IDS, RESULTS, SITE, fetch, gauge, save

# Whole UTC hours covering each recorded flood and its approaches. Short events
# are diagnostic only and do not take part in selecting candidate parameters.
WINDOWS = {
    "2025-10-30": (18, 5),
    "2026-05-20": (22, 4),
    "2026-08-20": (21, 4),
    "2026-11-12": (16, 12),
    "2026-08-23": (10, 3),
    "2026-09-27": (0, 4),
}
HOURLY = "MultiSensor_QPE_01H_Pass2"
QUARTER = "RadarOnly_QPE_15M"
RADAR = "https://noaa-mrms-pds.s3.amazonaws.com/CONUS/"
INCH = 25.4


def timestamp(value):
    return datetime.fromisoformat(value).replace(tzinfo=UTC)


def grid_value(product, time, point):
    tag = time.strftime("%Y%m%d-%H%M%S")
    key = f"{product}_00.00"
    url = RADAR + f"{key}/{tag[:8]}/MRMS_{key}_{tag}.grib2.gz"
    name = f"{product}-{tag}.grib2.gz"
    path = download(name, url)
    sample = RAW / (name + ".sample.json")
    if sample.exists():
        stored = json.loads(sample.read_bytes())
        if stored["point"] == list(point):
            return stored["mm"]
    with rasterio.io.MemoryFile(gzip.decompress(path.read_bytes())) as mem, mem.open() as src:
        metadata = src.tags(1)
        assert metadata["GRIB_UNIT"] == "[mm]", metadata
        assert int(metadata["GRIB_VALID_TIME"]) == int(time.timestamp())
        assert math.isclose(src.res[0], 0.01, abs_tol=1e-7)
        r, c = src.index(*point)
        value = round(float(next(src.sample([point]))[0]), 3)
        assert 0 <= value < 500, (product, tag, value)
        save(sample, {"point": list(point), "pixel": list(src.xy(r, c)), "mm": value})
    return value


def gauges(day, start, minutes):
    readings = {k: [None] * minutes for k in ("JFK", "LGA")}
    with gauge(day).open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            # Accumulation labelled by end of interval.
            t = int((timestamp(row["valid(UTC)"]) - start).total_seconds() / 60) - 1
            if not 0 <= t < minutes:
                continue
            v = row["precip"]
            if v not in ("M", "", "None"):
                readings[row["station"]][t] = round((0 if v == "T" else float(v)) * INCH, 4)
    data = {}
    for k, r in readings.items():
        observed = [v for v in r if v is not None]
        data[k] = {
            "coverage": len(observed) / minutes,
            "mm": round(sum(observed), 3) if observed else None,
        }
    # Select solely by availability, favor JFK at similar coverage.
    choice = next((s for s in ("JFK", "LGA") if data[s]["coverage"] >= 0.95), None)
    series = [v if v is not None else 0.0 for v in readings[choice]] if choice else None
    return data, choice, series


def observation(e, start):
    depths = json.loads(e["flood_profile_depth_inches"])
    times = json.loads(e["flood_profile_time_secs"])
    assert len(times) == len(depths) > 0
    assert all(a < b for a, b in itertools.pairwise(times))
    offset = (timestamp(e["flood_start_time"]) - start).total_seconds()
    return {
        "start": e["flood_start_time"] + "Z",
        "seconds": [int(offset + t) for t in times],
        "depthIn": depths,
        "peakIn": float(e["max_depth_inches"]),
        "peakSec": round(offset + 60 * float(e["onset_time_mins"])),
        "durationMin": [float(e[f"duration_above_{d}_inches_mins"]) for d in [4, 12, 24]],
    }


def extract():
    metadata, events, city = fetch()
    point = (float(metadata[0]["longitude"]), float(metadata[0]["latitude"]))
    runs = []
    for day, (hour, count) in WINDOWS.items():
        start = timestamp(day) + timedelta(hours=hour)
        end = start + timedelta(hours=count)
        rain = []
        totals = []
        for h in range(count):
            stop = start + timedelta(hours=h + 1)
            total = grid_value(HOURLY, stop, point)
            quarters = [
                grid_value(QUARTER, stop - timedelta(minutes=t), point) for t in (45, 30, 15, 0)
            ]
            # Allocate the gauge-adjusted total by the radar-only temporal shape.
            # In an hour with zero radar weight retain a uniform rate.
            weights = [v / sum(quarters) for v in quarters] if sum(quarters) > 0 else [0.25] * 4
            rain.extend([round(total * w / 15, 9) for w in weights for _ in range(15)])
            totals.append({"pass2Mm": total, "radar15Mm": quarters})
        assert abs(sum(rain) - sum(h["pass2Mm"] for h in totals)) < 1e-5
        gauges_summary, station, gauge_mm = gauges(day, start, len(rain))
        obs = []
        for sensor in IDS:
            same = [
                e
                for e in events
                if e["sensor_id"] == sensor and start <= timestamp(e["flood_start_time"]) < end
            ]
            obs.append(
                observation(max(same, key=lambda e: float(e["max_depth_inches"])), start)
                if same
                else None
            )
        for o in obs:
            if o:
                assert o["seconds"][-1] <= 60 * len(rain)
        print(day, round(sum(rain), 2), gauges_summary, [v["peakIn"] if v else "-" for v in obs])
        runs.append(
            {
                "id": day,
                "kind": "event" if day in DATES else "check",
                "start": start.isoformat().replace("+00:00", "Z"),
                "mm": round(sum(rain), 3),
                "rain": rain,
                "hours": totals,
                "gauges": gauges_summary,
                "gaugeStation": station,
                "gaugeRain": gauge_mm,
                "observations": obs,
            }
        )
    save(SITE / "storms.json", runs, True)
    save(
        RESULTS / "observations.json",
        {
            "networkEventsMay20Local": len(city),
            "deepestId": city[0]["sensor_id"],
            "deepestIn": float(city[0]["max_depth_inches"]),
            "sensors": metadata,
            "recordCount": len(events),
            "stormCount": len(DATES),
            "storms": [
                {
                    "id": s["id"],
                    "start": s["start"],
                    "mm": s["mm"],
                    "gauges": s["gauges"],
                    "kind": s["kind"],
                    "peaks": [v["peakIn"] if v else None for v in s["observations"]],
                }
                for s in runs
            ],
        },
    )
    return runs


if __name__ == "__main__":
    extract()
