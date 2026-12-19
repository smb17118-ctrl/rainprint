# Validation | Hollis, Queens

Generated from [recorded experiments](../results/validation-inputs.json), [search scores](../results/search.json) and [final comparisons](../results/validation.json). Run `npm run validate` for the full experiment, or `npm run report` to rebuild these tables from committed results.

The [separate Python check](../data-pipeline/check_validation.py) recalculates the training losses, selected settings, withheld metrics, calibration and small checks directly from the archived profiles. It checks the scoring without rerunning the hydraulic model.

**Held-out street peaks**

8/15 (53.3%) of street peaks fall within ±30%. 12/15 (80.0%) peak times fall within ±15 minutes. The depth target of at least 60% was missed. The timing target was missed on some pairs. These results do not support reliable street-level prediction.

| Set | Pairs | Peak MAE m | Peak MAPE | Time MAE min | Pooled NSE | Peak ±30% | Time ±15 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Held out | 15 | 0.187 | 35.6% | 8.5 | 0.583 | 8/15 (53.3%) | 12/15 (80.0%) |
| Calibration | 15 | 0.187 | 35.6% | 8.5 | 0.583 | 8/15 (53.3%) | 12/15 (80.0%) |

The published replay uses **L1-44.45-0.75**, selected on all four events. Its measured performance is **calibration**. In each held-out fold, the excluded event supplied no fitting loss. The omitted-storm setting matched the all-storm setting in 4 of 4 folds. That is why both rows are identical. The selections are separate, but they reuse the same model runs. The four events are from one neighborhood and do not establish geographic transfer.

## Experiment

See the [frozen protocol](PROTOCOL.md) and [source definitions](DATA_SOURCES.md). We searched 16 settings on a 16 m mesh, then simulated the required finalists at 4 m in Float64. 82 distinct combinations of mesh, storm, forcing and setting include the small checks and forcing sensitivity. Maximum relative water residual was 9.64e-13. The L1 pools are topographic approximations. Settings read as level, connected-area capacity in mm/h and, for inlet capture, fraction blocked.

| Excluded | Training events | Selected | Training loss | Test peak MAE m | Test NSE |
| --- | --- | --- | --- | --- | --- |
| 2025-10-30 | 2026-05-20, 2026-08-20, 2026-11-12 | L1-44.45-0.75 | 0.2864 | 0.135 | 0.223 |
| 2026-05-20 | 2025-10-30, 2026-08-20, 2026-11-12 | L1-44.45-0.75 | 0.3330 | 0.296 | 0.229 |
| 2026-08-20 | 2025-10-30, 2026-05-20, 2026-11-12 | L1-44.45-0.75 | 0.3048 | 0.196 | -2.2e-5 |
| 2026-11-12 | 2025-10-30, 2026-05-20, 2026-08-20 | L1-44.45-0.75 | 0.3226 | 0.101 | -0.980 |

### Why this setting?

The numbers below are dimensionless losses on the 16 m search grid. Each column carries equal weight when that storm is in the training set. Lower is better. The effective drainage rate sits at the top of the declared grid. The study cannot identify a precise hydraulic limit. Obstruction here scales a nominal opening. A selected value does not measure how many drains were blocked in Hollis.

| Setting | 2025-10-30 | 2026-05-20 | 2026-08-20 | 2026-11-12 | All-event mean |
| --- | --- | --- | --- | --- | --- |
| L0-12 | 1.7996 | 0.8383 | 1.4595 | 4.8575 | 2.2387 |
| L0-25.4 | 1.1295 | 0.6959 | 1.0654 | 2.0270 | 1.2294 |
| L0-38.1 | 0.7138 | 0.6171 | 0.8477 | 1.0418 | 0.8051 |
| L0-44.45 | 0.6716 | 0.5881 | 0.7269 | 0.5441 | 0.6327 |
| L1-12-0.25 | 1.5084 | 0.7118 | 1.3558 | 3.3712 | 1.7368 |
| L1-12-0.5 | 1.5347 | 0.7164 | 1.3628 | 3.4530 | 1.7667 |
| L1-12-0.75 | 1.5956 | 0.7240 | 1.3791 | 3.6130 | 1.8279 |
| L1-25.4-0.25 | 0.6157 | 0.4708 | 0.7955 | 0.7035 | 0.6464 |
| L1-25.4-0.5 | 0.6424 | 0.4754 | 0.8002 | 0.7618 | 0.6700 |
| L1-25.4-0.75 | 0.7155 | 0.5154 | 0.8679 | 0.8988 | 0.7494 |
| L1-38.1-0.25 | 0.3922 | 0.2856 | 0.3540 | 0.4341 | 0.3665 |
| L1-38.1-0.5 | 0.3940 | 0.2929 | 0.3711 | 0.3215 | 0.3449 |
| L1-38.1-0.75 | 0.4494 | 0.3090 | 0.4778 | 0.3437 | 0.3950 |
| L1-44.45-0.25 | 0.5294 | 0.3279 | 0.3792 | 0.6043 | 0.4602 |
| L1-44.45-0.5 | 0.4687 | 0.2958 | 0.3730 | 0.5679 | 0.4263 |
| L1-44.45-0.75 | 0.3875 | 0.2478 | 0.3325 | 0.2790 | 0.3117 |

### Drainage-level diagnostics at 16 m

| Set | Pairs | Peak MAE m | Peak MAPE | Time MAE min | Pooled NSE | Peak ±30% | Time ±15 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L0 | 15 | 0.255 | 49.5% | 45.4 | -0.282 | 5/15 (33.3%) | 3/15 (20.0%) |
| L1 | 15 | 0.192 | 36.5% | 8.4 | 0.545 | 8/15 (53.3%) | 13/15 (86.7%) |

Neither level met both targets on the screening mesh. A uniform drain or a one-way inlet cannot reproduce sewer water returning under pressure. A spatially uniform radar estimate, coarse routing, inlet placement and the elevation reference can each change the peak. Neither a negative nor a positive NSE identifies which mechanism caused the discrepancy.

### Effect of refining the mesh

| Set | Pairs | Peak MAE m | Peak MAPE | Time MAE min | Pooled NSE | Peak ±30% | Time ±15 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16 m screening mesh | 15 | 0.192 | 36.5% | 8.4 | 0.545 | 8/15 (53.3%) | 13/15 (86.7%) |
| 4 m final mesh | 15 | 0.187 | 35.6% | 8.5 | 0.583 | 8/15 (53.3%) | 12/15 (80.0%) |

Both rows evaluate the settings selected on the screening mesh against the same observations. Street minima, roof coverage and the dilution of local intake change with resolution. Use the second row for reported skill. This pair of meshes cannot establish numerical convergence.

## Event windows

Recorded storms use the UTC start date as the identifier in results, tables and downloaded file names. The replay shows the New York start date. An evening in Queens can fall on the following UTC day. Each local endpoint includes its own offset. Elapsed minutes begin at the start of the window.

| UTC key | Use | New York start | New York end | Minutes |
| --- | --- | --- | --- | --- |
| 2025-10-30 | Main | 2025-10-30T14:00-04:00 | 2025-10-30T19:00-04:00 | 300 |
| 2026-05-20 | Main | 2026-05-20T18:00-04:00 | 2026-05-20T22:00-04:00 | 240 |
| 2026-08-20 | Main | 2026-08-20T17:00-04:00 | 2026-08-20T21:00-04:00 | 240 |
| 2026-11-12 | Main | 2026-11-12T11:00-05:00 | 2026-11-12T23:00-05:00 | 720 |
| 2026-08-23 | Control | 2026-08-23T06:00-04:00 | 2026-08-23T09:00-04:00 | 180 |
| 2026-09-27 | Control | 2026-09-26T20:00-04:00 | 2026-09-27T00:00-04:00 | 240 |

## Street measurements

![All withheld hydrographs across the four FloodNet sites](media/validation.svg)

1. 183rd St / 90th Ave
2. 184th St / 91st Ave
3. Liberty Ave / 183rd St
4. Woodhull Ave / 193rd St

The November Liberty Avenue profile is absent. It is excluded from all denominators. Model peaks and durations use one-minute output over the full event. NSE uses only paired observed instants. Pooled NSE compares the sum of squared prediction errors to the variation of all observed depths around one common mean. It can look good because storms have different typical depths. The additional within-profile efficiency is one minus the same error sum divided by the sum of squared deviations from each profile’s own mean. This comparison is descriptive. The means require the observed floods and never enter model selection. Positive errors mean overprediction. TP, FP, FN and TN are the threshold classifications. Hit uses observed positives, false-positive rate uses observed negatives and false alarm ratio uses predicted positives. Rates with no denominator remain undefined.

### Would a typical peak be enough?

For each held-out sensor and storm, predict the median peak measured by that sensor in the other main storms. Average the middle two peaks when the count is even. Missing profiles and small control events contribute nothing. This comparator uses no information about rainfall in the test storm. The hydraulic model uses the storm’s recorded rainfall.

| Sensor | Pairs | Model MAE m | Median MAE m | Model bias m | Model too low | Model closer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 15 | 0.187 | 0.355 | -0.164 | 13 | 13 |
| 183rd St / 90th Ave | 4 | 0.141 | 0.484 | -0.098 | 3 | 4 |
| 184th St / 91st Ave | 4 | 0.177 | 0.307 | -0.177 | 4 | 4 |
| Liberty Ave / 183rd St | 3 | 0.426 | 0.263 | -0.426 | 3 | 1 |
| Woodhull Ave / 193rd St | 4 | 0.064 | 0.344 | -0.018 | 3 | 4 |

MAE measures absolute peak error. Bias is the signed average of modeled minus measured peaks. “Model closer” counts strictly smaller absolute errors, with 0 ties overall. Repeated underestimates warrant checking the local elevation datum, the inlet condition and the possibility of surcharging pipes before relying on a design comparison there.

This is an exploratory comparison added after the search. It changes no settings, event selection or score. The other storms can include later dates, and only a few events enter each median. Treat both estimates as retrospective. [Individual comparisons and training peaks](../results/peak-check.json).

### Held out across storms

| Set | Pairs | Peak MAE m | Peak MAPE | Time MAE min | Pooled NSE | Peak ±30% | Time ±15 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| All | 15 | 0.187 | 35.6% | 8.5 | 0.583 | 8/15 (53.3%) | 12/15 (80.0%) |
| 183rd St / 90th Ave | 4 | 0.141 | 38.3% | 9.6 | 0.540 | 3/4 (75.0%) | 3/4 (75.0%) |
| 184th St / 91st Ave | 4 | 0.177 | 34.3% | 13.1 | 0.380 | 2/4 (50.0%) | 2/4 (50.0%) |
| Liberty Ave / 183rd St | 3 | 0.426 | 56.8% | 5.5 | 0.112 | 0/3 (0.0%) | 3/3 (100.0%) |
| Woodhull Ave / 193rd St | 4 | 0.064 | 18.3% | 5.3 | 0.826 | 3/4 (75.0%) | 4/4 (100.0%) |

Mean signed peak error -0.164 m (-31.9%). Mean signed peak-time error -2.9 min over 14 timed pairs. Pooled RMSE 0.184 m over 1565 paired instants.

**How well did the curves track each flood?** 8 of 15 profiles with a defined Nash–Sutcliffe efficiency (NSE) had a negative score. A constant line at that profile’s measured mean would have made less squared error. As a diagnostic, keeping the same model error but centering observations separately within each profile gives an efficiency of **0.091**.

| Date | Sensor | Setting | Observed m | Model m | Error m | Error % | Δt min | NSE | Samples |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2025-10-30 | 1 | L1-44.45-0.75 | 0.295 | 0.239 | -0.056 | -18.9% | 8.5 | 0.499 | 91 |
| 2025-10-30 | 2 | L1-44.45-0.75 | 0.295 | 0.213 | -0.082 | -27.9% | -8.9 | -0.217 | 32 |
| 2025-10-30 | 3 | L1-44.45-0.75 | 0.507 | 0.179 | -0.328 | -64.6% | -9.8 | -1.279 | 45 |
| 2025-10-30 | 4 | L1-44.45-0.75 | 0.487 | 0.413 | -0.074 | -15.2% | -0.7 | 0.191 | 75 |
| 2026-05-20 | 1 | L1-44.45-0.75 | 1.172 | 0.933 | -0.239 | -20.4% | 10.2 | 0.216 | 72 |
| 2026-05-20 | 2 | L1-44.45-0.75 | 0.815 | 0.412 | -0.403 | -49.5% | -6.0 | -1.104 | 72 |
| 2026-05-20 | 3 | L1-44.45-0.75 | 1.007 | 0.480 | -0.527 | -52.3% | 1.5 | 0.187 | 90 |
| 2026-05-20 | 4 | L1-44.45-0.75 | 0.954 | 0.941 | -0.013 | -1.3% | 4.6 | 0.811 | 105 |
| 2026-08-20 | 1 | L1-44.45-0.75 | 0.611 | 0.697 | 0.086 | 14.1% | 10.0 | -0.598 | 54 |
| 2026-08-20 | 2 | L1-44.45-0.75 | 0.492 | 0.309 | -0.183 | -37.1% | -15.9 | -1.653 | 42 |
| 2026-08-20 | 3 | L1-44.45-0.75 | 0.795 | 0.371 | -0.424 | -53.4% | -5.2 | -0.027 | 51 |
| 2026-08-20 | 4 | L1-44.45-0.75 | 0.688 | 0.780 | 0.092 | 13.4% | 4.3 | 0.632 | 70 |
| 2026-11-12 | 1 | L1-44.45-0.75 | 0.185 | 0.000 | -0.185 | -100.0% | — | -0.446 | 127 |
| 2026-11-12 | 2 | L1-44.45-0.75 | 0.178 | 0.138 | -0.040 | -22.6% | -21.5 | 0.330 | 173 |
| 2026-11-12 | 4 | L1-44.45-0.75 | 0.183 | 0.104 | -0.079 | -43.3% | -11.8 | -3.906 | 466 |

Durations below give observed / modeled minutes. Positive peak-time error means the model peaked late. An em dash indicates unavailable data.

| Date | Sensor | ≥4 in | ≥12 in | ≥24 in | 4 / 12 / 24 in classification |
| --- | --- | --- | --- | --- | --- |
| 2025-10-30 | 1 | 19.6 / 24.3 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |
| 2025-10-30 | 2 | 23.6 / 29.8 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |
| 2025-10-30 | 3 | 38.4 / 26.3 | 24.9 / 0.0 | 0.0 / 0.0 | TP / FN / TN |
| 2025-10-30 | 4 | 56.3 / 38.8 | 31.1 / 21.1 | 0.0 / 0.0 | TP / TP / TN |
| 2026-05-20 | 1 | 56.8 / 69.0 | 49.8 / 56.5 | 37.3 / 39.7 | TP / TP / TP |
| 2026-05-20 | 2 | 77.8 / 58.9 | 67.0 / 38.5 | 40.8 / 0.0 | TP / TP / FN |
| 2026-05-20 | 3 | 67.9 / 68.7 | 60.7 / 45.4 | 45.8 / 0.0 | TP / TP / FN |
| 2026-05-20 | 4 | 96.0 / 78.4 | 78.8 / 65.5 | 51.8 / 48.1 | TP / TP / TP |
| 2026-08-20 | 1 | 30.3 / 56.8 | 24.2 / 42.7 | 0.3 / 19.9 | TP / TP / TP |
| 2026-08-20 | 2 | 41.6 / 48.3 | 30.0 / 3.7 | 0.0 / 0.0 | TP / TP / TN |
| 2026-08-20 | 3 | 46.9 / 61.1 | 39.5 / 26.5 | 25.5 / 0.0 | TP / TP / FN |
| 2026-08-20 | 4 | 59.7 / 71.2 | 44.7 / 55.6 | 17.2 / 33.4 | TP / TP / TP |
| 2026-11-12 | 1 | 16.3 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | FN / TN / TN |
| 2026-11-12 | 2 | 12.4 / 16.0 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |
| 2026-11-12 | 4 | 22.6 / 6.7 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |

| Threshold | Mean minutes, obs / model | MAE min | TP | FN | FP | TN | Hit | False positive | False alarm ratio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 in | 44.4 / 43.6 | 12.3 | 14 | 1 | 0 | 0 | 93.3% | — | 0.0% |
| 12 in | 30.1 / 23.7 | 11.2 | 9 | 1 | 0 | 5 | 90.0% | 0.0% | 0.0% |
| 24 in | 14.6 / 9.4 | 10.3 | 4 | 3 | 0 | 8 | 57.1% | 0.0% | 0.0% |

### Calibration on all main storms

| Set | Pairs | Peak MAE m | Peak MAPE | Time MAE min | Pooled NSE | Peak ±30% | Time ±15 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| All | 15 | 0.187 | 35.6% | 8.5 | 0.583 | 8/15 (53.3%) | 12/15 (80.0%) |
| 183rd St / 90th Ave | 4 | 0.141 | 38.3% | 9.6 | 0.540 | 3/4 (75.0%) | 3/4 (75.0%) |
| 184th St / 91st Ave | 4 | 0.177 | 34.3% | 13.1 | 0.380 | 2/4 (50.0%) | 2/4 (50.0%) |
| Liberty Ave / 183rd St | 3 | 0.426 | 56.8% | 5.5 | 0.112 | 0/3 (0.0%) | 3/3 (100.0%) |
| Woodhull Ave / 193rd St | 4 | 0.064 | 18.3% | 5.3 | 0.826 | 3/4 (75.0%) | 4/4 (100.0%) |

Mean signed peak error -0.164 m (-31.9%). Mean signed peak-time error -2.9 min over 14 timed pairs. Pooled RMSE 0.184 m over 1565 paired instants.

**How well did the curves track each flood?** 8 of 15 profiles with a defined Nash–Sutcliffe efficiency (NSE) had a negative score. A constant line at that profile’s measured mean would have made less squared error. As a diagnostic, keeping the same model error but centering observations separately within each profile gives an efficiency of **0.091**.

| Date | Sensor | Setting | Observed m | Model m | Error m | Error % | Δt min | NSE | Samples |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2025-10-30 | 1 | L1-44.45-0.75 | 0.295 | 0.239 | -0.056 | -18.9% | 8.5 | 0.499 | 91 |
| 2025-10-30 | 2 | L1-44.45-0.75 | 0.295 | 0.213 | -0.082 | -27.9% | -8.9 | -0.217 | 32 |
| 2025-10-30 | 3 | L1-44.45-0.75 | 0.507 | 0.179 | -0.328 | -64.6% | -9.8 | -1.279 | 45 |
| 2025-10-30 | 4 | L1-44.45-0.75 | 0.487 | 0.413 | -0.074 | -15.2% | -0.7 | 0.191 | 75 |
| 2026-05-20 | 1 | L1-44.45-0.75 | 1.172 | 0.933 | -0.239 | -20.4% | 10.2 | 0.216 | 72 |
| 2026-05-20 | 2 | L1-44.45-0.75 | 0.815 | 0.412 | -0.403 | -49.5% | -6.0 | -1.104 | 72 |
| 2026-05-20 | 3 | L1-44.45-0.75 | 1.007 | 0.480 | -0.527 | -52.3% | 1.5 | 0.187 | 90 |
| 2026-05-20 | 4 | L1-44.45-0.75 | 0.954 | 0.941 | -0.013 | -1.3% | 4.6 | 0.811 | 105 |
| 2026-08-20 | 1 | L1-44.45-0.75 | 0.611 | 0.697 | 0.086 | 14.1% | 10.0 | -0.598 | 54 |
| 2026-08-20 | 2 | L1-44.45-0.75 | 0.492 | 0.309 | -0.183 | -37.1% | -15.9 | -1.653 | 42 |
| 2026-08-20 | 3 | L1-44.45-0.75 | 0.795 | 0.371 | -0.424 | -53.4% | -5.2 | -0.027 | 51 |
| 2026-08-20 | 4 | L1-44.45-0.75 | 0.688 | 0.780 | 0.092 | 13.4% | 4.3 | 0.632 | 70 |
| 2026-11-12 | 1 | L1-44.45-0.75 | 0.185 | 0.000 | -0.185 | -100.0% | — | -0.446 | 127 |
| 2026-11-12 | 2 | L1-44.45-0.75 | 0.178 | 0.138 | -0.040 | -22.6% | -21.5 | 0.330 | 173 |
| 2026-11-12 | 4 | L1-44.45-0.75 | 0.183 | 0.104 | -0.079 | -43.3% | -11.8 | -3.906 | 466 |

Durations below give observed / modeled minutes. Positive peak-time error means the model peaked late. An em dash indicates unavailable data.

| Date | Sensor | ≥4 in | ≥12 in | ≥24 in | 4 / 12 / 24 in classification |
| --- | --- | --- | --- | --- | --- |
| 2025-10-30 | 1 | 19.6 / 24.3 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |
| 2025-10-30 | 2 | 23.6 / 29.8 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |
| 2025-10-30 | 3 | 38.4 / 26.3 | 24.9 / 0.0 | 0.0 / 0.0 | TP / FN / TN |
| 2025-10-30 | 4 | 56.3 / 38.8 | 31.1 / 21.1 | 0.0 / 0.0 | TP / TP / TN |
| 2026-05-20 | 1 | 56.8 / 69.0 | 49.8 / 56.5 | 37.3 / 39.7 | TP / TP / TP |
| 2026-05-20 | 2 | 77.8 / 58.9 | 67.0 / 38.5 | 40.8 / 0.0 | TP / TP / FN |
| 2026-05-20 | 3 | 67.9 / 68.7 | 60.7 / 45.4 | 45.8 / 0.0 | TP / TP / FN |
| 2026-05-20 | 4 | 96.0 / 78.4 | 78.8 / 65.5 | 51.8 / 48.1 | TP / TP / TP |
| 2026-08-20 | 1 | 30.3 / 56.8 | 24.2 / 42.7 | 0.3 / 19.9 | TP / TP / TP |
| 2026-08-20 | 2 | 41.6 / 48.3 | 30.0 / 3.7 | 0.0 / 0.0 | TP / TP / TN |
| 2026-08-20 | 3 | 46.9 / 61.1 | 39.5 / 26.5 | 25.5 / 0.0 | TP / TP / FN |
| 2026-08-20 | 4 | 59.7 / 71.2 | 44.7 / 55.6 | 17.2 / 33.4 | TP / TP / TP |
| 2026-11-12 | 1 | 16.3 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | FN / TN / TN |
| 2026-11-12 | 2 | 12.4 / 16.0 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |
| 2026-11-12 | 4 | 22.6 / 6.7 | 0.0 / 0.0 | 0.0 / 0.0 | TP / TN / TN |

| Threshold | Mean minutes, obs / model | MAE min | TP | FN | FP | TN | Hit | False positive | False alarm ratio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 in | 44.4 / 43.6 | 12.3 | 14 | 1 | 0 | 0 | 93.3% | — | 0.0% |
| 12 in | 30.1 / 23.7 | 11.2 | 9 | 1 | 0 | 5 | 90.0% | 0.0% | 0.0% |
| 24 in | 14.6 / 9.4 | 10.3 | 4 | 3 | 0 | 8 | 57.1% | 0.0% | 0.0% |

### Small events excluded from fitting

| Set | Pairs | Peak MAE m | Peak MAPE | Time MAE min | Pooled NSE | Peak ±30% | Time ±15 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| All | 2 | 0.011 | 57.2% | 0.9 | 0.118 | 1/2 (50.0%) | 1/2 (50.0%) |
| 183rd St / 90th Ave | 1 | 0.017 | 100.0% | — | -0.586 | 0/1 (0.0%) | 0/1 (0.0%) |
| Woodhull Ave / 193rd St | 1 | 0.005 | 14.4% | 0.9 | -0.335 | 1/1 (100.0%) | 1/1 (100.0%) |

Mean signed peak error -0.006 m (-42.8%). Mean signed peak-time error -0.9 min over 1 timed pairs. Pooled RMSE 0.010 m over 59 paired instants.

**How well did the curves track each flood?** 2 of 2 profiles with a defined Nash–Sutcliffe efficiency (NSE) had a negative score. A constant line at that profile’s measured mean would have made less squared error. As a diagnostic, keeping the same model error but centering observations separately within each profile gives an efficiency of **-0.459**.

| Date | Sensor | Setting | Observed m | Model m | Error m | Error % | Δt min | NSE | Samples |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-08-23 | 4 | L1-44.45-0.75 | 0.038 | 0.044 | 0.005 | 14.4% | -0.9 | -0.335 | 9 |
| 2026-09-27 | 1 | L1-44.45-0.75 | 0.017 | 0.000 | -0.017 | -100.0% | — | -0.586 | 50 |

Durations below give observed / modeled minutes. Positive peak-time error means the model peaked late. An em dash indicates unavailable data.

| Date | Sensor | ≥4 in | ≥12 in | ≥24 in | 4 / 12 / 24 in classification |
| --- | --- | --- | --- | --- | --- |
| 2026-08-23 | 4 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | TN / TN / TN |
| 2026-09-27 | 1 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | TN / TN / TN |

| Threshold | Mean minutes, obs / model | MAE min | TP | FN | FP | TN | Hit | False positive | False alarm ratio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 in | 0.0 / 0.0 | 0.0 | 0 | 0 | 0 | 2 | — | 0.0% | — |
| 12 in | 0.0 / 0.0 | 0.0 | 0 | 0 | 0 | 2 | — | 0.0% | — |
| 24 in | 0.0 / 0.0 | 0.0 | 0 | 0 | 0 | 2 | — | 0.0% | — |

## How much does rainfall change the result?

Totals in mm. Airport observations are independent point measurements and may miss a localized cloudburst. The gauge is used as an alternative input only.

| Storm | Airport | Site radar | Radar × 0.8 | Radar × 1.2 | Airport gauge |
| --- | --- | --- | --- | --- | --- |
| 2025-10-30 | JFK | 45.30 | 36.24 | 54.36 | 38.86 |
| 2026-05-20 | JFK | 52.10 | 41.68 | 62.52 | 27.94 |
| 2026-08-20 | LGA | 62.80 | 50.24 | 75.36 | 60.45 |
| 2026-11-12 | JFK | 61.20 | 48.96 | 73.44 | 90.42 |

Peak depths in metres using each held-out setting at 16 m. All columns use the same mesh. Differences include spatial sampling and storm timing. This envelope is a sensitivity check without a confidence interpretation.

| Storm | Sensor | Observed | Radar | Radar × 0.8 | Radar × 1.2 | Gauge |
| --- | --- | --- | --- | --- | --- | --- |
| 2025-10-30 | 1 | 0.295 | 0.427 | 0.166 | 0.756 | 0.571 |
| 2025-10-30 | 2 | 0.295 | 0.096 | 0.050 | 0.177 | 0.162 |
| 2025-10-30 | 3 | 0.507 | 0.080 | 0.000 | 0.243 | 0.170 |
| 2025-10-30 | 4 | 0.487 | 0.461 | 0.240 | 0.717 | 0.557 |
| 2026-05-20 | 1 | 1.172 | 0.882 | 0.544 | 1.043 | 0.072 |
| 2026-05-20 | 2 | 0.815 | 0.870 | 0.123 | 1.421 | 0.008 |
| 2026-05-20 | 3 | 1.007 | 0.431 | 0.150 | 0.740 | 0.000 |
| 2026-05-20 | 4 | 0.954 | 0.849 | 0.538 | 1.093 | 0.140 |
| 2026-08-20 | 1 | 0.611 | 0.789 | 0.386 | 0.958 | 0.730 |
| 2026-08-20 | 2 | 0.492 | 0.352 | 0.089 | 1.296 | 0.173 |
| 2026-08-20 | 3 | 0.795 | 0.305 | 0.088 | 0.599 | 0.249 |
| 2026-08-20 | 4 | 0.688 | 0.740 | 0.414 | 0.991 | 0.691 |
| 2026-11-12 | 1 | 0.185 | 0.197 | 0.070 | 0.430 | 0.747 |
| 2026-11-12 | 2 | 0.178 | 0.052 | 0.017 | 0.088 | 0.185 |
| 2026-11-12 | 3 | — | 0.000 | 0.000 | 0.086 | 0.267 |
| 2026-11-12 | 4 | 0.183 | 0.260 | 0.148 | 0.460 | 0.688 |

## Solver verification

| Gate | Test | Requirement | Measured | Result |
| --- | --- | --- | --- | --- |
| A1 | Rough lake at rest | Both < 1e-10 | 1.16e-14 m²/s, 4.44e-16 m | Pass |
| A2 | Rain on blocks | Mass < 1e-10, no clipping or invalid depths | 4.32e-15, 0 m³ clipped, 0 invalid | Pass |
| A3a | Subcritical street | Error < 1% | 0.290% | Pass |
| A3b | Supercritical street | Error < 15% | 11.407% | Pass |
| A4 | Kinematic plane | NSE by case, equilibrium error < 0.5% | Largest discharge error 0.148% | Pass |
| A5 | Wet and dry dam breaks | L1 depth error < 1% of reservoir head | 0.409% wet, 0.402% dry | Pass |
| A6 | Transpose | Difference < 1e-10 | 2.22e-16 | Pass |
| B1 | Open boundary, storage and real inlet pools | Relative closure < 1e-9 | 4.40e-15 | Pass |
| P1 | Tagging into 32 m zones | Total ±0.5%, R² ≥ 0.995, ponds ±2% | 0.000% total, R² 0.99997, 0.022% ponds | Pass |
| G1 | Adaptive GPU, L0 | Map ≤ 2%, each KPI ≤ 2%, volume ≤ 0.5% | 0.000272%, 0.000196%, 0.000100% | Pass |
| G1 | Adaptive GPU, L1 | Map ≤ 2%, each KPI ≤ 2%, volume ≤ 0.5% | 0.000306%, 0.000904%, 0.000026% | Pass |

B1 applies extreme intensity for 12 min followed by 3 min dry to all 2,926 mapped inlets. Capture was capped on 290 of 372 steps. The check accounts for infiltrated water once, as deep percolation plus the amount still in the subsurface bucket.

| Water balance component | m³ |
| --- | --- |
| rain | 205240.71322 |
| soil | 6098.66490 |
| storedBelow | 34089.54603 |
| outflow | 7869.41914 |
| sewer | 10081.56080 |
| surface | 147101.52235 |
| clip | 0.00000 |

### A4 and scheme choice

| Slope | Cell m | Model NSE | Minimum NSE | Equilibrium error |
| --- | --- | --- | --- | --- |
| 0.005 | 1 | 0.9883 | 0.90 | -0.000% |
| 0.005 | 2 | 0.9335 | 0.90 | -0.001% |
| 0.005 | 4 | 0.9180 | 0.90 | -0.005% |
| 0.02 | 1 | 0.9961 | 0.97 | -0.001% |
| 0.02 | 2 | 0.9941 | 0.97 | -0.001% |
| 0.02 | 4 | 0.9852 | 0.97 | -0.005% |
| 0.05 | 1 | 0.9711 | 0.95 | -0.000% |
| 0.05 | 2 | 0.9206 | diagnostic | -0.000% |
| 0.05 | 4 | 0.8313 | diagnostic | -0.021% |
| 0.1 | 1 | 0.9431 | diagnostic | -0.000% |
| 0.1 | 2 | 0.8250 | diagnostic | -0.000% |
| 0.1 | 4 | 0.5883 | diagnostic | -0.148% |

On the 4 m mesh, thin sheet flow at a 5% slope concentrates too slowly. NSE is 0.8313 there. The 5% gate is expressly at 1 m. At 10% none of the methods should be relied on for the timing of thin overland flow on a coarse grid.

The [original C comparison](../results/comparison.json) lists NSE at 1 / 2 / 4 m. At a 5% slope the supercritical normal-depth errors at 4 m were HLL+ChenNoelle 11.41%, HLL+Audusse 38.51%, LocalInertial 109.80%. This is why the application uses HLL with Chen–Noelle even though local inertia does well on gentle planes.

| Slope | HLL + Chen–Noelle | HLL + Audusse | Local inertia, Fr ≤ 1 |
| --- | --- | --- | --- |
| 0.005 | 0.9883 / 0.9335 / 0.9180 | 0.9889 / 0.9416 / 0.9439 | 0.9993 / 0.9985 / 0.9965 |
| 0.02 | 0.9961 / 0.9941 / 0.9852 | 0.9661 / 0.9449 / 0.9218 | 0.9993 / 0.9985 / 0.9965 |
| 0.05 | 0.9711 / 0.9206 / 0.8313 | 0.7020 / 0.6502 / 0.6024 | 0.8743 / 0.8721 / 0.8668 |
| 0.1 | 0.9431 / 0.8250 / 0.5883 | 0.3314 / 0.2574 / 0.1917 | 0.6154 / 0.6128 / 0.6069 |

### G1 on the full Hollis extent

The hour uses 2.13 in/h. L0 uses its default capacity. The 16 m L1 test uses 38.1 mm/h with 50% obstruction. At full resolution the inlet test uses the selected 44.45 mm/h and 75% effective obstruction. The map error divides the sum of absolute peak differences by the sum of reference peaks over the union of cells exceeding 5 cm. Volume compares the final surface volume. KPIs include all threshold counts, residential and basement counts, peak area, road length, harmful volume, peak surface volume and all four sensor peaks. G1 reads each sensor from the maximum over all solver steps on both devices. The field comparison and public gauge plots instead use minute samples. The extended comparisons also include the hazard areas and damage estimates.

| Drain | Cell m | Time steps | Steps | Wet cells | GPU seconds | Wet map | Worst KPI | Volume | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| L0 | 16 | adaptive | 2785 | 5471 | 3.36 | 0.000272% | 0.000196% | 0.000100% | Pass |
| L1 | 16 | adaptive | 2855 | 4976 | 3.50 | 0.000306% | 0.000904% | 0.000026% | Pass |
| L0 | 4 | Float64 schedule | 17522 | 103819 | 53.48 | 0.005509% | 0.008183% | 0.004208% | Pass |
| L0 | 4 | adaptive | 17522 | 103819 | 76.62 | 0.005511% | 0.008183% | 0.004210% | Pass |
| L1 | 4 | Float64 schedule | 17366 | 92471 | 74.98 | 0.002344% | 0.009540% | 0.001667% | Pass |
| L1 | 4 | adaptive | 17365 | 92471 | 94.12 | 0.002373% | 0.009540% | 0.001665% | Pass |

The measured WebGL renderer was ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A1) Direct3D11 vs_5_0 ps_5_0, D3D11). The timed section includes GPU execution, readbacks, minute-level metrics and the final peak map. It excludes downloading the scenario and compiling the program. Adaptive runs find the maximum characteristic speed before every step and keep the remaining time on the GPU. Scheduled runs use the CPU step history for this exact scenario and sample the stability bound every 128 steps. Only the adaptive measurements represent choosing the next time step on the fly.

L0 (scheduled) met the one-minute target at 53.48 s. L0 (adaptive) missed the one-minute target at 76.62 s. L1 (scheduled) missed the one-minute target at 74.98 s. L1 (adaptive) missed the one-minute target at 94.12 s. A successful accuracy check is independent of this performance target. See [how to reproduce a run](REPRODUCE.md).

[Analytical values](../results/analytical.json) · [B1 ledger](../results/budget.json) · [L0 GPU](../results/gpu.json) · [L1 GPU](../results/gpu-l1.json) · [4 m L0 scheduled](../results/gpu-4m.json) · [4 m L0 adaptive](../results/gpu-4m-adaptive.json) · [4 m L1 scheduled](../results/gpu-4m-l1.json) · [4 m L1 adaptive](../results/gpu-4m-l1-adaptive.json) · [Tagging](../results/tagging.json)

The result is for screening. See [limitations](LIMITATIONS.md) before using any exposure count.
