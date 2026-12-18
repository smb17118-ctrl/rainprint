# What the map can tell you

Rainprint is a preliminary screening study. It cannot certify safety, predict whether a specific home will flood, route emergency travel, or support construction. There is no real-time warning function.

## Read the measurements first

- FloodNet measures water at a point above the road. The simulated cell is a nearby low point. A reported height difference links the two only if the surface between them is nearly level. Over a curb, that assumption may fail.
- The published archive contains quality-controlled **events**. A gap between readings is unknown. Missing profiles do not establish dry streets. The model starts from an empty surface and a drained soil bucket. Prior rain can matter.
- Radar accumulation represents a spatial pixel, applied uniformly across the model. The quarter-hour pattern lacks minute-scale bursts. Airport rain can differ markedly over a few kilometres. Hydraulic uncertainty and rainfall uncertainty are entangled.

## Streets, drains and terrain

- First-order finite volumes diffuse a wetting front. In the plane tests, a thin sheet on a steep slope takes too long to concentrate at the coarser spacings. Coarse preview results must be compared against a baseline at the **same** resolution.
- The lidar predates recent works. Grid cells cannot preserve every doorstep, curb, driveway, tree pit or gap. The 183rd Street underpass needed explicit conditioning. Check the [terrain decisions](DECISIONS.md) before interpreting its results. The domain includes the mapped surface basin. Subsurface connections can cross that boundary.
- Sewer capacity is a simplified loss. The initial replay has no pipe-by-pipe geometry, invert levels, tide, backwater or reverse flow. A pooled cap cannot demonstrate that an actual line has spare capacity. A catch basin in a database may be clogged or disconnected.
- Rain on a raised roof flows over its raster edge. A real downspout can discharge to a different yard or directly to a pipe. Land cover, existing stormwater assets and perviousness are approximations.
- Curves and statistics use solver outputs. Display frames store centimetres, omit films below 15 mm and interpolate in space and time. Small isolated patches may come and go on the display.

## People and interventions

Buildings count when the water outside reaches a threshold. A basement code is a lot attribute. Neither observation proves interior inundation, residential occupancy below grade or injury. No resident or source block should be assigned blame.

Attribution is linear bookkeeping of a nonlinear hydraulic process. Removing a source changes routing and can displace water. Its attributed share alone cannot establish the benefit of a design.

Any damage and cost estimates are planning-level, order of magnitude. Local floor levels, contents, utilities, access, soils, maintenance, easements and construction prices need field evidence. Require survey, community consultation, utility coordination, geotechnical and sewer-network checks, professional design and agency review before implementation.

The amber lines are connections between model positions sampled over time. They are neither surveyed drains nor measured water paths. The source map apportions tagged volume by approximate tax block, with no inference of responsibility. The dashed circle expands when samples are sparse and can include hydraulically separate patches. A single-run rainprint records sources in a nonlinear system. It cannot predict what would happen if the rain had fallen elsewhere. We assess an intervention by solving the water equations again.
