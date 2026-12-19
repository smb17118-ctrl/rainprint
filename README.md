# Rainprint

**Every flood has a rainprint. Trace it. Fix it. Prove it.**

[Open the live twin](https://smb17118-ctrl.github.io/rainprint/) · [Watch the demo](https://smb17118-ctrl.github.io/rainprint/watch.html) · [Read the validation report](docs/VALIDATION.md)

Rainprint traces a street flood in Hollis, Queens, back to the roofs and pavement that supplied the water, then tests what a neighborhood could change on a fixed budget.

![Clicking a flooded street reveals amber paths back to the blocks where rain fell](docs/media/trace.gif)

On May 20, 2026, a FloodNet sensor at 183rd Street and 90th Avenue measured **46.14 inches of water over the road**. The held-out simulation put the peak at **36.73 inches**. Take the [60-second tour](https://smb17118-ctrl.github.io/rainprint/?show=tour) to see where the two curves agree, where they diverge and what that means for a proposed fix.

## What is new

- **[Trace a spot](https://smb17118-ctrl.github.io/rainprint/?show=trace).** Pick a street and a time. The map follows sampled rain tags backward through the modeled flow to their source blocks.
- **See the concentration.** In May, 18.9% of the modeled area supplied 50.6% of the tagged water at least 12 inches deep beside buildings at peak exposure.
- **[Test a design](https://smb17118-ctrl.github.io/rainprint/?show=plan).** Paint an intervention or compare a $2M starter plan, a $6M roof and garden plan and a same-price sewer upgrade.
- **Challenge the siting.** On the 32 m planning grid the roof and garden layout beat 189 of 200 random layouts with the same quantities. [See every trial](docs/DESIGN_RESULTS.md).
- **[Take the evidence](https://smb17118-ctrl.github.io/rainprint/?show=report).** Export a 5-page report, GeoJSON, DXF and [tables for costs, field visits and performance](docs/EXPORTS.md).

Source-to-impact analysis has a [research history](docs/REFERENCES.md). To our knowledge, the contribution here is linking a single tagged run to interactive queries, a priced design and a test against measured street depths. Tags estimate where water came from. Only a rerun can estimate the effect of removing it.

## How well does it work?

| Check | Result | How to read it |
| --- | --- | --- |
| Held-out peak depth | **8 / 15** within ±30% | Target was at least 60% of available sensor profiles |
| Held-out peak time | **12 / 15** within ±15 minutes | Dry misses stay in the denominator |
| Calibration peak depth | 8 / 15 within ±30% | Reuses the same events for fitting and scoring |
| Numerical checks | 10 / 10 passed | Includes conservation, tagging and GPU agreement |
| Tagging experiment | R² 0.99997 | Closed-basin zone volumes compared with the solver |

**The model missed the depth target.** It underestimated 13 of 15 peaks. In a separate exploratory check, it was closer to the measured peak in 13 of 15 cases than simply using that sensor’s median peak from the other storms. All folds selected the same setting as calibration, which explains the identical scores.

The [predeclared protocol](docs/PROTOCOL.md) fits 16 candidate settings to 3 storms at a time. Each of the 4 storms takes a turn as the unseen event. Search uses 16 m cells. Final scores use 4 m Float64 runs. A missing profile gets no score.

![Measured and simulated depth curves grouped by storm and sensor](docs/media/validation.svg)

The result is a **screening study**. The main uncertainties include rainfall over individual streets, drainage capacity and the height of local sags. A sewer pool can limit capture but cannot return water through a manhole. Exterior water is a warning sign. It cannot tell us whether a particular basement flooded. [Limits on use](docs/LIMITATIONS.md) · [Why Hollis](docs/CONTEXT.md)

## What the budget buys

The $6M plan combines 13,341 m² of blue roofs and 4,302 m² of curb gardens across 18 blocks. Together they hold about 2,164 m³. Capital ranges from $3.18M to $11.27M, with annual upkeep around $302,965 at middle rates. These [costs](docs/COSTS.md) and [loss estimates](docs/ECONOMICS.md) are planning-level, order of magnitude.

| May replay at 4 m | Peak deep water beside buildings | Peak at the street sensor |
| --- | ---: | ---: |
| Existing conditions | 24,867 m³ | 36.73 in |
| Starter · $2M | 24,603 m³ | 35.92 in |
| Roofs and gardens · $6M | 24,334 m³ | 34.99 in |
| Sewer upgrade · $6M | 24,355 m³ | 33.56 in |

**The answer changes with the objective.** In May, the full roof and garden plan cut peak exposure by **533 m³ (2.14%)**, about 21 m³ more than the sewer upgrade. At the street sensor the sewer upgrade produced a peak 1.43 inches lower than the roof and garden plan. For context, the held-out model missed the measured peak by 9.41 inches here. We would check the drainage and elevations in the field before choosing either option.

The [starter plan](docs/DESIGN_RESULTS.md#what-does-the-first-stage-buy) cut peak volume by **265 m³**, or **49.7%** of the larger plan’s reduction. The larger plan keeps every starter site. We calculate changes before rounding.

**The clock matters.** During [moderate design rain](docs/DESIGN_RESULTS.md#what-changes-at-equal-capital-cost), roofs and gardens cut the district peak more. During extreme rain the sewer upgrade cut both peaks more, assuming spare capacity downstream. The roof and garden plan reduced [exposure over time](docs/DESIGN_RESULTS.md#does-duration-change-the-comparison) more during that same hour.

The [extended GPU replay](docs/AFTER_RAIN_RESULTS.md) follows the water for 180 minutes. In the extreme design case, rain stopped at minute 60. Baseline exposure peaked at **minute 68**. Over the full window the sewer upgrade avoided more volume-hours. This extension has no field observations.

The comparison counts water in open cells at least 12 inches deep beside buildings at each run’s worst minute. During the event, 7 fewer residential buildings reached this depth outside, including 5 fewer with a possible basement. These counts do not establish that any home stayed dry. The [storm-by-storm comparison](docs/DESIGN_RESULTS.md) reports the fine-grid reruns separately from the coarser search.

## Evidence by judging criterion

| Criterion | Where to look |
| --- | --- |
| Innovation & Creativity | [Origin and fate of the May rain](docs/TRACE.md) · [Attribution method](docs/METHODS.md) |
| Technical Implementation | [Validation and numerical benchmarks](docs/VALIDATION.md) · [Continuous integration](https://github.com/smb17118-ctrl/rainprint/actions) |
| Engineering Feasibility | [Unit costs and sizing](docs/COSTS.md) · [Drawing and export checks](docs/EXPORTS.md) |
| Sustainability & Societal Impact | [Compare equal budgets](https://smb17118-ctrl.github.io/rainprint/?show=compare) · [Storm-by-storm results](docs/DESIGN_RESULTS.md) · [Exposure and damage assumptions](docs/ECONOMICS.md) |
| Presentation & Documentation | [Interactive evidence](https://smb17118-ctrl.github.io/rainprint/?show=prove) · [Claims ledger](docs/CLAIMS.md) |

## Run locally

The [reproduction guide](docs/REPRODUCE.md) covers the scientific study, CAD checks, media and device tests.

Use Node.js 24 and npm. The processed terrain, storms, sensor profiles and compact replays come with the checkout. No keys or accounts are needed.

```sh
npm ci
npx playwright install chromium --only-shell
npm run verify
npm run dev
```

After building, `npm run e2e` tests the local site. `npm run e2e:live` tests the public site. For the long offline study use `npm run analysis`. Read [how to rebuild the data](docs/DATA_SOURCES.md), the [selection rules](docs/PROTOCOL.md) and the [design experiment](docs/OPTIMIZATION.md) first.

```mermaid
flowchart LR
  terrain["Elevation, land cover and inlets"] --> mesh["Hollis grid"]
  rain["Radar and gauges"] --> solver["Shallow-water solver"]
  mesh --> solver
  solver --> archive["Replays and rain tags"]
  archive --> search["Plan search and hydraulic reruns"]
  solver --> check["Held-out scoring"]
  sensors["FloodNet profiles"] --> check
  archive --> web["Browser twin"]
  search --> web
  check --> web
  web --> report["Plan, cost and evidence"]
```

The site serves static files. The browser uses WebGL2 for the map and float calculations where supported, a Worker for coarse local trials and stored results for replay. [Methods](docs/METHODS.md) · [Engineering decisions](docs/DECISIONS.md)

## Credits and AI disclosure

**{{AUTHOR}} · {{SCHOOL}}** commissioned and directed Rainprint and is responsible for review and submission.

An AI assistant developed the concept and specification. Anthropic Claude wrote the supplied C prototype. OpenAI Codex (GPT-6) implemented the software, pipeline, tests, documentation and video. Piper synthesized the narration locally. [Full disclosure](docs/AI_DISCLOSURE.md).

Credit to FloodNet at NYU and CUNY, NYC Open Data and City agencies, USGS, NOAA, the Iowa Environmental Mesonet and the cited researchers. [Data sources](docs/DATA_SOURCES.md) · [References](docs/REFERENCES.md) · [Software and media](docs/NOTICES.md) · [MIT license](LICENSE). Upstream data retain their own terms.

Do not use Rainprint for emergency decisions, building safety assessments or construction.
