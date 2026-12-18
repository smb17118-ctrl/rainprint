# Design experiment

This specification precedes evaluation of the showcase plans. It does not change the hydrology search. The objective concerns the May event. All other storms test how those same sites perform under different rain. The plans are screening alternatives. Neither the optimiser nor the map knows whether a particular roof can bear extra loading.

## Objective and options

Use the peak simultaneous surface-water volume in open cells touching building exteriors where depth is at least 12 in. Sum the full water column once per cell at each minute, then take the maximum. A change in peak minute is allowed. Maximizing avoided volume is a screening objective for exterior exposure, not a guarantee of a dry basement.

Group eligible 4 m cells by approximate tax block and practice. Exclude occupied cells, including known constructed DEP sites. Rank a group by the sum of its intercepted tag volume estimates divided by its indicative capital. For ranking only, count each harmful tag once per visited cell, from release to peak at minute samples. Include the source even if the tag left by the first sample. Cap a cell's capture estimate at its added storage. These weights are overlapping opportunities and cannot be summed as avoided water.

## Selection

- Build a surface and roof portfolio up to $2 million, then continue the same path up to $6 million. Use green and blue roofs, permeable pavement, rain gardens and plazas. Test grey capacity separately at equal spending.
- For each $500,000 increment try three rankings. The first uses all opportunities per dollar. The second uses rain on the site per dollar. The third considers passing water per dollar. Order cells in a group by that same signal, break ties deterministically and restrict the last site to the remaining quantity. A final partial cell has proportionally reduced storage and drawdown flux or pipe length. An expenditure ceiling does not authorize a purchase.
- Run each distinct proposal over the entire domain and complete May window on the 32 m planning mesh. Choose the largest positive incremental reduction per dollar over the preceding accepted plan. Stop if no proposal helps or the ceiling is reached. Keep rejected results. The path is a heuristic, without a global optimality guarantee.
- The grey comparator adds equivalent trunk capacity along mapped centerlines in blocks prioritized by exposed-water tags. Rate against the same dollar amount as the selected larger plan. A constrained inlet may prevent use of the added capacity. Compare both alternatives with unmodified conditions at the same resolution.
- Re-evaluate the fixed plans on the reference grid. Differences between search and reference results measure sensitivity to grid resolution. Report a loss or reversal when it occurs. The preference for a portfolio on one storm does not establish its value under all future conditions.

## Controls

Compare the larger accepted portfolio to 200 seeded, equal-spend random placements on the identical planning grid. Keep the budget per practice fixed. Randomize the block order and eligible cells within a block without replacement, respecting overlaps and the same cost ceilings. Draw scarcer types first. Report the entire distribution, arithmetic mean, median, and strict count beaten, with ties separate. This tests placement, conditional on the selected practice mix.

For a second check, take six disjoint nonempty block-and-practice groups in descending opportunity per dollar, one per distinct block. Use a budget of half their total capital. Evaluate every feasible subset of the six indivisible options. Compare the optimum with a greedy search that tests each affordable addition by full re-simulation, with identical forcing, mesh and budget.

The in-browser quick search is a separate, time-bounded screen. Finish any running simulation before accepting a step. The time budget limits starting additional solves and cannot guarantee a fixed number of trials on a particular device. Show the grid and realized progress. Reproducible showcase results always refer to the offline runs.

See the [parameter register](../src/model/parameters.json), [sizing and price basis](COSTS.md), [exposure method](METHODS.md) and [known limits](LIMITATIONS.md).
