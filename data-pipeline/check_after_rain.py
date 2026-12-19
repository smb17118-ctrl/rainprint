"""Recompute the window comparison from the released minute series.

This standard-library reader checks the summaries, including the reversal
minute, without importing the application or requiring a GPU. It cannot
recover the stepwise peak maps, hydraulic states or outlet fluxes.
"""
from hashlib import sha256
from math import fsum, isclose, isfinite
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
EVENTS = ("limited", "moderate", "extreme", "ida")
PLANS = {"base": "base", "showcase": "surface", "grey": "sewer", "starter": None}
COLUMNS = ["deep_perimeter_m3", "surface_m3", *(f"sensor_{i}_m" for i in range(1, 5))]
RAIN, END = 60, 180


def burden(values, minute):
    """Integrate from the initial state to a particular minute, in m³·h."""
    return fsum(a + b for a, b in zip(values[:minute], values[1:minute + 1])) / 120


def final_lead(surface, sewer):
    # A positive difference means lower cumulative exposure with the
    # surface plan. Reintegrate from scratch for each possible end time.
    gaps = [burden(sewer, k) - burden(surface, k) for k in range(RAIN, END + 1)]
    if gaps[0] * gaps[-1] >= 0:
        return None
    return 1 + max(k for k, v in enumerate(gaps, RAIN) if v * gaps[-1] <= 0)


def compare(run, compact):
    event, plan = run["storm"], run["plan"]
    raw = (ROOT / "public/scenarios/hollis" / f"{plan}-{event}.json").read_bytes()
    assert sha256(raw).hexdigest() == run["replay"], (plan, event, "reference changed")
    cpu = json.loads(raw)
    series = cpu["series"]
    assert run["dx"] == cpu["dx"] == 4 and cpu["storm"] == event
    assert run["duration"] == RAIN == len(series) - 1
    assert run["following"] == END - RAIN
    assert run["clipped"] == 0 and 0 < run["worstCFL"] <= 1.00001
    assert run["wetCells"] > 0 and 0 <= run["depthError"] <= 0.02 * run["referenceColumn"]
    rows = run["samples"]
    assert len(rows) == END + 1 and rows[0] == [0] * len(COLUMNS)
    for row in rows:
        assert len(row) == len(COLUMNS) and all(isfinite(x) and x >= 0 for x in row)
        assert row[0] <= row[1], (event, plan, "exposure exceeds all surface water")
    deep, water, primary, *_ = zip(*rows)
    for gpu, name, limit in ((deep, "harmful", 0.02), (water, "volume", 0.005)):
        gap = max(abs(a - b[name]) for a, b in zip(gpu, series))
        assert gap <= limit * cpu["kpi"][name], (event, plan, name)
    assert abs(water[RAIN] / cpu["budget"]["surface"] - 1) <= 0.005
    assert abs(max(primary[:RAIN + 1]) / cpu["deepest"][0] - 1) <= 0.02

    if compact is not None:
        first = max(deep[:RAIN + 1])
        peak = max(deep)
        assert compact["first"] == first and compact["peak"] == peak
        assert compact["minute"] == deep.index(peak)
        assert compact["end"] == deep[-1]
        for key, n in (("firstHours", RAIN), ("hours", END)):
            assert isclose(compact[key], burden(deep, n), rel_tol=1e-12)
        if plan == "base":
            assert compact["atRainEnd"] == deep[RAIN]
            assert compact["siteAtRainEnd"] == water[RAIN]
            assert compact["siteAtExposurePeak"] == water[deep.index(peak)]
    return deep


def main():
    if not __debug__:
        raise RuntimeError("Run without optimization so assertions are active")
    archive = json.loads((ROOT / "results/recession.json").read_bytes())
    digest = json.loads((ROOT / "results/after-rain.json").read_bytes())
    assert archive["columns"] == COLUMNS
    runs = {(r["storm"], r["plan"]): r for r in archive["runs"]}
    assert len(runs) == len(archive["runs"]) == len(PLANS) * len(EVENTS)
    assert [e["id"] for e in digest] == list(EVENTS)
    for record in digest:
        event = record["id"]
        assert record["rain"] == RAIN and record["minutes"] == END
        values = {p: compare(runs[event, p], record[k] if k else None) for p, k in PLANS.items()}
        flip = final_lead(values["showcase"], values["grey"])
        assert record["reversal"] == flip, (event, "ordering")
        print(event, "peak minute", values["base"].index(max(values["base"])), "change in lead", flip)
        for m in (RAIN, END):
            peak = max(values["base"][:m + 1])
            hours = burden(values["base"], m)
            for p in ("starter", "showcase", "grey"):
                delta = peak - max(values[p][:m + 1])
                total = hours - burden(values[p], m)
                print(f"  {m:3d} min {p:8s} peak cut {delta:9.2f} m³  exposure cut {total:9.2f} m³·h")
    print(len(runs), "continuations and", len(digest), "paired horizon checks passed")


if __name__ == "__main__":
    main()
