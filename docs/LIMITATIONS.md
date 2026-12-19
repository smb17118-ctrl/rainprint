# What the map can tell you

Rainprint is a preliminary screening study. It cannot certify safety, predict whether a specific home will flood, route emergency travel, or support construction. There is no real-time warning function.

## Read the measurements first

- FloodNet measures water at a point above the road. The simulated cell is a nearby low point. A reported height difference links the two only if the surface between them is nearly level. Over a curb, that assumption may fail.
- The published archive contains quality-controlled **events**. A gap between readings is unknown. Missing profiles do not establish dry streets. The model starts from an empty surface and a drained soil bucket. Prior rain can matter.
- Radar accumulation represents a spatial pixel, applied uniformly across the model. The quarter-hour pattern lacks minute-scale bursts. Airport rain can differ markedly over a few kilometres. Hydraulic uncertainty and rainfall uncertainty are entangled. A short burst on one side of a divide can change which blocks contribute most. Test the rankings with spatial rainfall fields and local gauges before focusing work on one block.

## What the street tests missed

The [held-out comparisons](VALIDATION.md) show a tendency to underestimate peaks. The model missed every scored Liberty Avenue peak by more than half and kept the primary street sensor dry during the November flood. A regional score cannot establish local accuracy there. The [individual curves](media/validation.svg) show why even a close peak is insufficient for sizing a project. Under the same rain, a brief pulse and a long recession can have very different consequences.

Pooled efficiency gives credit for separating small storms from large ones. Checking the shape of a flood also requires looking at the errors within each curve. The report gives both comparisons. The study reuses sensors and a neighborhood between folds, and short records from the same storm are correlated. There is no independent test of how a completed intervention changed water levels.

## Streets, drains and terrain

- First-order finite volumes diffuse a wetting front. In the plane tests, a thin sheet on a steep slope takes too long to concentrate at the coarser spacings. Coarse preview results must be compared against a baseline at the **same** resolution.
- Each replay begins with a dry street and the assumed storage available. It does not simulate the prior storms or establish initial soil moisture. A partly filled tank or saturated garden may accept much less of the next burst. Check prior rainfall, storage levels and drawdown, then repeat the comparison under wet starting conditions.
- The lidar predates recent works. Grid cells cannot preserve every doorstep, curb, driveway, tree pit or gap. The 183rd Street underpass needed explicit conditioning. Check the [terrain decisions](DECISIONS.md) before interpreting its results. The domain includes the mapped surface basin. Subsurface connections can cross that boundary.
- Sewer capacity is a simplified loss. The fitted model has no pipe-by-pipe geometry, invert levels, tide, backwater or reverse flow. A pooled cap cannot demonstrate that an actual line has spare capacity. A catch basin in a database may be clogged or disconnected.
- Rain on a raised roof flows over its raster edge. A real downspout can discharge to a different yard or directly to a pipe. A blue roof on a piped connection may change sewer loading with little effect at the modeled curb. Trace the actual drains and overflow routes before crediting a reduction at that street. Land cover, existing stormwater assets and perviousness are approximations.
- The map stores depths in whole centimetres, omits films below 15 mm and clips values above 2.55 m. It interpolates between saved times. The WebGL view also smooths between cells. The map probe reads the containing cell. The gauge readout uses the simulated street low point with a sensor offset, so it can differ from a nearby probe.
- **Highlight changes** subtracts these rounded maps at the same time. Cyan indicates a reduction with the plan and orange an increase. Changes below 3 cm are hidden. Colors saturate at 12 cm. A blank patch can mean a change too small to show, clipping, or a difference at another time. Use the paired building counts for threshold decisions. They use the unrounded simulated peaks.

## People and interventions

Buildings count when the water outside reaches a threshold. A basement code is a lot attribute. Neither observation proves interior inundation, residential occupancy below grade or injury. The mapped hazard uses modeled depth, speed and an assumed debris factor. It cannot locate people, assess evacuation needs or identify a safe route. No resident or source block should be assigned blame.

Attribution is linear bookkeeping of a nonlinear hydraulic process. Removing a source changes routing and can displace water. The [block shares](TRACE.md) describe water found within a chosen radius at one modeled time. A large share can be replaced by water from elsewhere, and some storage fills before that water arrives. Compare a rerun with explicit work against its baseline to estimate a change. Never treat a percentage of traced water as a promised reduction or a measure of responsibility.

Many garden cells in the [larger plan](DESIGN_RESULTS.md#how-dispersed-is-the-work) stand alone. The layout uses an area rate and may underprice mobilization, traffic control and recurring service at dispersed sites. A shared cell edge does not establish continuity at the curb. A shared footprint does not establish that a roof can carry water or that its owner will participate. The [field schedule](EXPORTS.md#planning-field-visits) groups review tasks so that local engineers can check those assumptions.

Any damage and cost estimates are planning-level, order of magnitude. Local floor levels, contents, utilities, access, soils, maintenance, easements and construction prices need field evidence. Require survey, community consultation, utility coordination, geotechnical and sewer-network checks, professional design and agency review before implementation.

The amber lines are connections between model positions sampled over time. They are neither surveyed drains nor measured water paths. The source map apportions tagged volume by approximate tax block, with no inference of responsibility. The dashed circle expands when samples are sparse and can include hydraulically separate patches. A single-run rainprint records sources in a nonlinear system. It cannot predict what would happen if the rain had fallen elsewhere. We assess an intervention by solving the water equations again.

## Where the findings may change

| Decision | Why the study may not carry over | Evidence to seek |
| --- | --- | --- |
| Increase inlet or sewer capacity | At a sag, a full pipe can return water through a manhole. The simulated loss cannot reverse. More capacity in the model may give relief where the actual downstream line cannot accept flow. | Verify rim and invert elevations, receiving levels and pipe connectivity. Test surcharge with a connected hydraulic model. |
| Prefer the optimized layout | The [random comparison](DESIGN_RESULTS.md) was run on the coarser planning grid. Grid size changes the volume and the apparent benefit. Rechecking the finalists on the finer grid leaves the ranking against the random layouts unresolved. | Repeat the comparison at finer resolution and survey how water can enter each practice. |
| Budget a scattered installation | The patch count measures grid connectivity. Access, roof reinforcement, mobilization and maintenance visits need separate estimates. | Group feasible work by actual access and responsible operator. Price each visit and site before comparing life-cycle costs. |
| Transfer the fit | These records were selected from known floods. Other storms at the same instruments share the terrain, rain approximation and measurement conventions. Performance on a dry street, a new neighborhood or an unobserved extreme remains uncertain. | Freeze the settings and check new locations and non-flood events as well as floods. |
| Rely on interactive speed | [GPU measurements](DECISIONS.md) depend on the browser, adapter, competing workloads and time step. A phone-sized browser test on a laptop does not establish speed on a handset. | Time the intended device and connection. Inspect the replay or use the flat map when a live calculation is unavailable. |
