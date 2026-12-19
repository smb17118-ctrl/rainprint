"""Recheck the frozen field experiment from the released series using only Python.

No imports from the solver, data builder, or TypeScript scoring code. The
constants below specify the published protocol independently. This is a
verification of selection and scoring, not an independent hydrodynamic model.
"""

import json
from math import fsum, isclose, isfinite, sqrt
from pathlib import Path
from statistics import fmean

ROOT = Path(__file__).resolve().parents[1]
MAIN = ("2025-10-30", "2026-05-20", "2026-08-20", "2026-11-12")
CHECKS = ("2026-08-23", "2026-09-27")
INCH = 0.0254
CUTS = [4 * INCH, 12 * INCH, 24 * INCH]
RATES = (12, 25.4, 38.1, 44.45)
GRID = [("L0", r, None) for r in RATES] + [
    ("L1", r, b) for r in RATES for b in (0.25, 0.50, 0.75)
]


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def key(candidate):
    return candidate["level"], candidate["capacity"], candidate.get("clog")


def expect(actual, expected):
    if expected is None:
        assert actual is None, actual
    else:
        assert isclose(actual, expected, rel_tol=2e-10, abs_tol=5e-11), (actual, expected)


def above(series, limit):
    # Integrate the fraction of each minute on the upper side of a crossing.
    parts = []
    for a, b in zip(series, series[1:]):
        if min(a, b) >= limit:
            parts.append(1)
        elif max(a, b) > limit:
            t = (limit - a) / (b - a)
            parts.append(t if a > b else 1 - t)
    return fsum(parts)


def interpolated(depth, second):
    minute, rem = divmod(second, 60)
    if rem == 0:
        return depth[minute]
    return ((60 - rem) * depth[minute] + rem * depth[minute + 1]) / 60


def evaluate(event, profiles):
    assert len(profiles) == len(event["observations"])
    for k, (obs, h) in enumerate(zip(event["observations"], profiles)):
        assert len(h) == len(event["rain"]) + 1
        assert all(isfinite(x) and x >= 0 for x in h)
        if not obs:
            continue
        observations = [x * INCH for x in obs["depthIn"]]
        assert len(observations) == len(obs["seconds"]) > 0
        measured = max(observations)
        expect(measured, obs["peakIn"] * INCH)
        # The event onset field (in minutes) and the timestamp of the first
        # peak sample (in seconds) can round to adjacent seconds.
        stamp = obs["seconds"][observations.index(measured)]
        assert abs(stamp - obs["peakSec"]) <= 1
        peak_at = max(range(len(h)), key=h.__getitem__)
        peak = h[peak_at]
        time = peak_at - obs["peakSec"] / 60 if peak else None
        diff = peak - measured
        squares = [(interpolated(h, t) - x) ** 2 for t, x in zip(obs["seconds"], observations)]
        duration = [above(h, limit) for limit in CUTS]
        duration_error = fmean(abs(x - y) for x, y in zip(duration, obs["durationMin"]))
        loss = (
            (0.45 * abs(diff) + 0.30 * sqrt(fmean(squares))) / max(measured, CUTS[0])
            + 0.15 * (abs(time) / 60 if time is not None else 1)
            + 0.10 * duration_error / 60
        )
        yield dict(
            storm=event["id"], sensor=k, model=peak, measured=measured, timing=time,
            difference=diff, relative=diff / measured, loss=loss, duration=duration,
            observed_duration=obs["durationMin"], observations=observations, sse=fsum(squares)
        )


def ratio(a, b):
    return a / b if b else None


def verify_group(name, group, rows):
    pairs = {(p["storm"], p["sensor"]): p for p in group["pairs"]}
    assert len(pairs) == len(group["pairs"]) == len(rows)
    by_profile = []
    for r in rows:
        observed = r["observations"]
        mean = fmean(observed)
        centered = fsum((v - mean) ** 2 for v in observed)
        by_profile.append(centered)
        p = pairs[r["storm"], r["sensor"]]
        expect(p["nse"], 1 - r["sse"] / centered if centered else None)
        expect(p["obsSum"], fsum(observed))
        expect(p["obsSquare"], fsum(v * v for v in observed))
        for field in ("model", "measured", "difference", "relative", "timing", "loss", "sse"):
            expect(p[field], r[field])
        for j, interval in enumerate(p["durations"]):
            expect(interval["modeled"], r["duration"][j])
            expect(interval["observed"], r["observed_duration"][j])
    pool = group["pooled"]
    assert pool["count"] == len(rows)
    yy = [x for r in rows for x in r["observations"]]
    avg = fmean(yy)
    sst = fsum((x - avg) ** 2 for x in yy)
    sse = fsum(r["sse"] for r in rows)
    expect(pool["nse"], 1 - sse / sst if sst else None)
    if fsum(by_profile):
        within = 1 - sse / fsum(by_profile)
        negative = sum(r["sse"] > d > 0 for d, r in zip(by_profile, rows))
        eligible = sum(d > 0 for d in by_profile)
        print(name, f"within-profile efficiency {within:.3f}, {negative}/{eligible} negative")
    expect(pool["rmse"], sqrt(sse / len(yy)))
    expect(pool["mae"], fmean(abs(r["difference"]) for r in rows))
    expect(pool["mape"], fmean(abs(r["relative"]) for r in rows))
    times = [abs(r["timing"]) for r in rows if r["timing"] is not None]
    expect(pool["timeMae"], fmean(times) if times else None)
    assert pool["samples"] == len(yy)
    depth_hits = sum(abs(r["relative"]) <= 0.30 for r in rows)
    time_hits = sum(t <= 15 for t in times)
    assert pool["depthHits"] == depth_hits and pool["timeHits"] == time_hits
    assert pool["depthPass"] == (depth_hits / len(rows) >= 0.60)
    assert pool["timePass"] == (time_hits == len(rows))
    for j, limit in enumerate(CUTS):
        counts = dict(tp=0, fp=0, tn=0, fn=0)
        for r in rows:
            predicted, observed = r["model"] >= limit, r["measured"] >= limit
            counts[("t" if predicted == observed else "f") + ("p" if predicted else "n")] += 1
        cut = pool["thresholds"][j]
        expect(cut["limit"], limit)
        assert all(cut[k] == n for k, n in counts.items())
        tp, fp = counts["tp"], counts["fp"]
        expect(cut["hit"], ratio(tp, tp + counts["fn"]))
        expect(cut["falsePositive"], ratio(fp, fp + counts["tn"]))
        expect(cut["falseAlarm"], ratio(fp, fp + tp))
        expect(cut["mae"], fmean(abs(r["duration"][j] - r["observed_duration"][j]) for r in rows))
    print(name, len(rows), "pairs", len(yy), "samples", depth_hits, "depth hits", time_hits, "time hits")


def main():
    if not __debug__:
        raise RuntimeError("Run without -O so that the checks execute.")
    storms = {s["id"]: s for s in read("public/scenarios/hollis/storms.json")}
    archive = read("results/validation-inputs.json")
    report = read("results/validation.json")
    runs = {}
    for entry in archive:
        v = entry["values"]
        tag = v["storm"], v["dx"], key(v["candidate"]), entry["forcing"]
        assert tag not in runs, tag
        runs[tag] = v["depth"]
        b = entry["budget"]
        total = fsum(b[k] for k in ("storedBelow", "soil", "sewer", "outflow", "surface"))
        assert abs(total - b["rain"]) / b["rain"] < 1e-9 and b["clip"] == 0
    assert len(runs) == report["cases"]
    loss = {}
    published = {key(g["candidate"]): g["losses"] for g in read("results/search.json")["grid"]}
    assert list(published) == GRID
    for candidate in GRID:
        for event in MAIN:
            depth = runs[event, 16, candidate, "radar"]
            value = fmean(r["loss"] for r in evaluate(storms[event], depth))
            expect(published[candidate][event], value)
            loss[event, candidate] = value

    def choose(events):
        score = {c: fmean(loss[event, c] for event in events) for c in GRID}
        best = min(GRID, key=score.__getitem__)
        return best, score[best]

    full, value = choose(MAIN)
    assert full == key(report["shipped"])
    expect(report["loss"], value)
    assert [f["heldOut"] for f in report["folds"]] == list(MAIN)
    chosen = {}
    for fold in report["folds"]:
        event = fold["heldOut"]
        training = [s for s in MAIN if s != event]
        best, value = choose(training)
        assert training == fold["train"] and key(fold["candidate"]) == best
        expect(fold["loss"], value)
        chosen[event] = best
        for result, selection in (("withheld", best), ("calibrated", full)):
            data = fold[result]
            assert data["depth"] == runs[event, 4, selection, "radar"]
            variants = {a["variant"]: a["depth"] for a in data["ensemble"]}
            assert set(variants) == {"radar", "gauge", "high", "low"}
            for mode, depths in variants.items():
                assert depths == runs[event, 16, selection, mode]
    print("Verified", len(loss), "screening losses,", len(chosen), "folds and", len(runs), "water balances")
    for name, events in (("held", MAIN), ("calibration", MAIN), ("checks", CHECKS)):
        rows = []
        for event in events:
            setting = chosen[event] if name == "held" else full
            rows.extend(evaluate(storms[event], runs[event, 4, setting, "radar"]))
        verify_group(name, report[name], rows)


if __name__ == "__main__":
    main()
