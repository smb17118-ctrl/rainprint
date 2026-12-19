# After the last minute of design rain

## Question and analysis plan

The [primary optimization](OPTIMIZATION.md) and the equal-cost comparison use the largest simultaneous volume of deep water beside buildings **within the replay**. All design storms end with the rain. In the existing baseline replays the largest recorded burden occurs at that boundary. A later maximum would change the interpretation of an apparent reduction.

This is a post hoc check prompted by that observation. The settings below were specified before running the new extensions. No plan, choice of drainage settings or reported result in the original time window is being replaced. No extension of the observed floods is attempted. Their rainfall outside the archived windows is unknown.

- Use every design storm and all four layouts, including the unmodified site. Run the same prepared 4 m mesh and the shipped L1 model on the adaptive WebGL backend. Continue the one-hour input for an additional **two hours with zero rain**, chosen as twice the input duration. Maintain the same hydraulic state across the boundary. A longer observation period does not guarantee complete drainage.
- Keep minute samples of total surface volume, deep water beside buildings and the four street depths. Compare the first hour to the Float64 reference for that same storm and layout. Require zero positivity clipping and the same CFL bound throughout. Over the union of cells deeper than 5 cm in either peak raster, require the sum of absolute deviations divided by summed reference depth to stay within 2%. Require the peak depth at the primary street sensor to agree within 2%, and surface volume at cutoff within 0.5%. Compare each minute's exposure and surface volume to the reference minute, scaled by the corresponding reference maximum for stability near zero. Limit those errors to 2% and 0.5% respectively.
- Compare the two portfolios of equal central capital cost at the original and extended horizons using only like-for-like GPU runs. Also examine the smaller plan. State whether the ordering changes, how long after rain the largest exposure occurs and how much remains at the end. The post-rain hours have no independent field observations or Float64 tail check. The original reference remains the basis of the optimizer and its published scores.
- All runs and checks must be available before publishing a comparison. Keep the minute data for recomputation. A thresholded volume can change if just one cell moves across the limit. Assess the sizes of the differences before interpreting a ranking.

## Reproduction

Start with the [reproduction setup](REPRODUCE.md). To repeat just this experiment on a WebGL 2 system that supports float targets, first generate the Float64 reference rasters. The compute-only command leaves the published replays in place.

```sh
npm run reference -- --compute --storms=limited,moderate,extreme,ida
node scripts/recession.ts
```

The GPU command checks the solver and grid inputs, edits, parameters, original replay and reference raster before reusing an individual computation in `.cache/recession`. Use `--refresh` to repeat every GPU calculation. A full set is saved in `results/recession.json`. The row index is elapsed minutes including the initial dry state. Shared column labels and units are at the top of the file. A separate [protocol](PROTOCOL.md) governs the observed-storm calibration.
