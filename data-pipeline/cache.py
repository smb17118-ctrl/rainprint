"""Read-only downloads. No app token or network access needed for a cached replay."""

import datetime as dt
import hashlib
import json
import time
from pathlib import Path
from urllib.parse import urlencode

import requests

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / ".cache" / "raw"
RAW.mkdir(parents=True, exist_ok=True)
last_start = 0.0


def download(name, url, query=None, timeout=120):
    global last_start
    if query:
        url += "?" + urlencode(query, doseq=True)
    path = RAW / name
    meta = path.with_suffix(path.suffix + ".source.json")
    if path.exists() and meta.exists():
        record = json.loads(meta.read_text())
        if record["url"] == url and path.stat().st_size == record["bytes"]:
            return path
    for attempt in range(3):
        time.sleep(max(0.0, 1.2 - (time.monotonic() - last_start)))
        last_start = time.monotonic()
        print("GET", name, flush=True)
        try:
            with requests.get(url, stream=True, timeout=(20, timeout)) as response:
                response.raise_for_status()
                if "text/html" in response.headers.get("Content-Type", "") and not name.endswith(
                    ".html"
                ):
                    raise ValueError(f"{name}: expected data, got HTML")
                digest = hashlib.sha256()
                tmp = path.with_suffix(path.suffix + ".partial")
                with tmp.open("wb") as f:
                    for block in response.iter_content(1024 * 1024):
                        digest.update(block)
                        f.write(block)
                if not tmp.stat().st_size:
                    raise ValueError(f"Empty response for {name}")
                tmp.replace(path)
                meta.write_text(
                    json.dumps(
                        {
                            "url": url,
                            "sha256": digest.hexdigest(),
                            "bytes": path.stat().st_size,
                            "date": dt.datetime.now(dt.UTC).date().isoformat(),
                        },
                        indent=2,
                    )
                )
                return path
        except requests.RequestException as ex:
            if attempt == 2 or (
                ex.response is not None
                and 400 <= ex.response.status_code < 500
                and ex.response.status_code != 429
            ):
                raise
            time.sleep(5 * (attempt + 1))


def socrata(name, resource, select, where, order, limit=50000):
    url = f"https://data.cityofnewyork.us/resource/{resource}.json"
    path = download(
        name + ".json", url, {"$select": select, "$where": where, "$order": order, "$limit": limit}
    )
    rows = json.loads(path.read_bytes())
    if len(rows) >= limit:
        raise RuntimeError(f"{name}: possible truncation at {limit}")
    return rows
