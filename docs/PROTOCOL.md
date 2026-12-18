# Frozen comparison protocol

Recorded December 18, 2026 before the candidate search and before inspecting any leave-one-storm-out score. The site was chosen because of its known floods. The data and a preliminary 12 mm/h L0 May replay were visible during development. This is retrospective cross-validation within a site, not a blind prospective forecast. The code reuses the original L0 result when available. We do not adjust the search, sensors, storm windows, terrain, rainfall or scoring weights in response to held-out errors.

## Inputs and search

- The event windows and QC records are [archived](../public/scenarios/hollis/storms.json). October 30, 2025 and May 20, August 20 and November 12, 2026 are the main comparisons. August 23 and September 27, 2026 are small event checks excluded from all fitting. No QC profile means no paired score.
- Fit only to the uniform site MRMS estimate. Also run the selected settings on **0.8 and 1.2 times MRMS** and on the best-covered airport record, preferring JFK if its coverage reaches 95%. These are sensitivity tests on the search grid. Keep all variants and the radar baseline on that same mesh for this comparison. Do not pick a rain source using an observed flood peak.
- G1 passed on the whole area with 16 m cells. Search the entire domain at 16 m, exactly once per setting and event. Reduce the footprint cost by reusing the four results of each candidate across folds. Rerun each required finalist on the 4 m input grid in Float64. Use the full-precision simulations to evaluate the selected models. The coarse search can bias the choice of model. It cannot establish resolution independence.
- **L0** uses uniform loss on connected impervious area at 12, 25.4, 38.1 or 44.45 mm/h. **L1** tests the Cartesian product of the same rates with a blocked fraction of 0.25, 0.50 or 0.75. This gives 16 settings. The local HEC-22 rating uses one nominal 2 ft × 3 ft grate per mapped inlet, 80% clear area before obstruction. Blockage reduces area and effective perimeter in equal proportion. Limit total inlet capture to each topographic pool's connected area times its rate. These rates are sensitivity assumptions. No pipe measurement is inferred.
- Delineate approximate drainage pools on the 16 m bare-earth surface. Fill depressions from the perimeter. Seed a pool at the lowest point of each contiguous depression at least 1 ft deep over at least 0.25 acre, using the [City's mapped depth and area](https://services2.arcgis.com/IsDCghZ73NgoYoz5/ArcGIS/rest/services/Moderate_Current_Sea_Levels/FeatureServer) as consistency thresholds. Refill from these seeds and the boundary and trace steepest D8 paths, resolving flats by flood order. Keep outward drainage separate by boundary side. Pool assignment precedes calibration and is fixed across events. It is a topographic approximation without surveyed pipe links.

## Scoring and selection

For each available sensor profile, convert observations to metres. Compare to the simulated road low-point depth minus the **published offset**, floored at zero. Use the full storm window for modeled peak and threshold durations. Use the peak of the one-minute series, taking its first occurrence, and the first observed maximum at recorded seconds. In the event of a completely dry modeled sensor the timing error is missing and its timing cost is one. Retain dry misses in all denominators for the target fractions. Report modeled peak interpolation separately from any internal-step maximum on the map.

For each pair let H be the greater of measured peak and 4 in. Use a dimensionless loss with these components.

| Weight | Loss |
| --- | --- |
| 0.45 | Absolute difference in peaks divided by H |
| 0.30 | Depth RMSE at available observation times divided by H |
| 0.15 | Absolute peak-time error in hours |
| 0.10 | Mean absolute duration error in hours across 4, 12 and 24 in |

Linearly interpolate model samples to observation seconds. Do not fill observation gaps. Model duration integrates linear crossings of the thresholds over minute intervals. Use FloodNet's archived durations. Report paired Nash–Sutcliffe efficiency (NSE) and pool residuals using the mean over all paired observations for pooled NSE. A constant observation has undefined NSE. Count a peak at or above each threshold as a positive. Report the hit fraction TP/(TP+FN), false positive rate FP/(FP+TN) and false alarm ratio FP/(TP+FP). Return missing for a zero denominator. The two small checks help expose false alarms. They cannot turn missing reports into dry observations.

Average loss within each storm, then average training storms equally. Break exact ties in the order L0 before L1, then lower capacity, then lower blockage. For each main storm in turn, select the minimum on the other three and report the untouched storm. Separately select the minimum over all four storms for the shipped replay and call its performance **calibration**. Display the results even if the targets are missed. The depth target is at least 60% of all available pairs within ±30%. Report the fraction within ±15 minutes and whether every pair meets that timing target. There is no search over these performance targets.

## Interpretation

All comparisons use the same terrain, building mask, material parameters and sensor definitions. Neither numerical agreement nor a good aggregate fit establishes reliability at an individual address. An extension with a new process level would require a separate protocol record and reporting the earlier comparison unchanged.
