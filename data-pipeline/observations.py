"""Fetch the fixed monitoring panel and retain QC profiles in elapsed seconds."""

import json
from datetime import date, timedelta

from cache import ROOT, download, socrata

IDS = [
    "Q-183rd-st-90th-ave-1lmow0",
    "Q-184th-st-91st-ave-1lmro0",
    "Q-liberty-ave-183rd-st-2msf80",
    "Q-woodhull-ave-193rd-st-2msf80",
]
DATES = ["2025-10-30", "2026-05-20", "2026-08-20", "2026-11-12"]
SITE = ROOT / "public" / "scenarios" / "hollis"
SITE.mkdir(parents=True, exist_ok=True)
RESULTS = ROOT / "results"
RESULTS.mkdir(exist_ok=True)


def save(file, payload, compact=False):
    kwargs = {"separators": (",", ":")} if compact else {"indent": 2}
    file.write_text(
        json.dumps(payload, allow_nan=False, **kwargs) + "\n", encoding="utf8", newline="\n"
    )


def fetch():
    selection = "sensor_id IN (" + ",".join(repr(i) for i in IDS) + ")"
    sensors = socrata(
        "sensors",
        "kb2e-tjy3",
        "sensor_id,latitude,longitude,date_installed,lowest_point_height_delta_inches,tidally_influenced",
        selection,
        "sensor_id",
    )
    assert len(sensors) == 4
    sensors.sort(key=lambda x: IDS.index(x["sensor_id"]))
    events = socrata(
        "events",
        "aq7i-eu5q",
        "sensor_id,flood_start_time,flood_end_time,max_depth_inches,onset_time_mins,duration_mins,"
        "duration_above_4_inches_mins,duration_above_12_inches_mins,duration_above_24_inches_mins,"
        "flood_profile_depth_inches,flood_profile_time_secs",
        selection + " AND flood_start_time < '2026-12-18T00:00:00'",
        "flood_start_time,sensor_id",
    )
    city = socrata(
        "may-city",
        "aq7i-eu5q",
        "sensor_id,flood_start_time,max_depth_inches",
        "flood_start_time >= '2026-05-20T04:00:00' AND flood_start_time < '2026-05-21T04:00:00'",
        "max_depth_inches DESC,sensor_id",
    )
    return sensors, events, city


def gauge(day):
    start = date.fromisoformat(day)
    end = start + timedelta(days=2)
    return download(
        "gauge-" + day + ".csv",
        "https://mesonet.agron.iastate.edu/cgi-bin/request/asos1min.py",
        {
            "station": ["JFK", "LGA"],
            "year1": start.year,
            "month1": start.month,
            "day1": start.day,
            "year2": end.year,
            "month2": end.month,
            "day2": end.day,
            "tz": "UTC",
            "sample": "1min",
            "what": "download",
            "delim": "comma",
            "gis": "no",
            "vars": "precip",
        },
    )


if __name__ == "__main__":
    sensors, events, city = fetch()
    print(sensors, "City", len(city), city[:3])
    for e in events:
        print(
            e["flood_start_time"][:-4],
            IDS.index(e["sensor_id"]),
            e["max_depth_inches"],
            e["duration_mins"],
            len(json.loads(e["flood_profile_depth_inches"])),
        )
    for day in DATES:
        gauge(day)
