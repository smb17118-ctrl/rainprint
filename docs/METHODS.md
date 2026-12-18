# How Rainprint computes a flood

## Conservation law

Each square cell stores depth $h$ in metres and discharge per unit width $q=(hu,hv)$ in m²/s. The index $x$ increases east and $y$ increases south. For bed elevation $z$, rainfall $r$, intake $i$ and drain capture $d$ in m/s, the surface balance is

$$
\partial_t h + \nabla\cdot q = r - i - d .
$$

Ignoring source splitting for a moment, momentum obeys

$$
\partial_t q+\nabla\cdot(q\otimes q/h+g h^2 I/2)
=-gh\nabla z-gn^2 |q|q / h^{7/3}.
$$

Rain adds no horizontal momentum. Removed water takes the local velocity with it. All coordinates, routing and ledger entries use SI. Display conversions happen at the interface.

## A single face, two forces

The [Float64 implementation](../src/model/flow.ts) uses a first-order Godunov update and an HLL Riemann solver. It reconstructs the left and right states following [Chen and Noelle](https://doi.org/10.1137/15M1053074). For $w=z+h$,

$$z^*=\min(\max(z_L,z_R),w_L,w_R),\quad h_j^*=\max(0,\min(w_j-z^*,h_j)).$$

The HLL states retain the original cell velocities. Signal speeds bound $u\pm\sqrt{gh^*}$ on wet faces. At a dry front the expansion speed on the dry side uses twice the wet celerity. If both sides are dry the transported mass is zero. With opposing signal speeds the HLL flux of conserved variables $U$ is

$$F=\frac{s_R F_L-s_L F_R+s_Ls_R(U_R-U_L)}{s_R-s_L}.$$

Both cells use this same mass flux. For momentum normal to the face, each side adds $\tfrac12g(h_j^*+h_j)(z^*-z_j)$ to the HLL momentum flux. This retains the force on the upper cell of a steep step. Computing $z^*-z_j$ from bed differences keeps a shallow film independent of the elevation datum. Tangential momentum is advected. North–south faces swap the velocity components.

The semi-implicit friction divisor is $1+\Delta t\,gn^2|q^{new}|/h^{7/3}$, using discharge after transport and before friction. Depths of at most one micrometre carry no momentum. The time step is the smaller of $\Delta x/4$ seconds and $0.25\Delta x/\max(\max(|u|,|v|)+\sqrt{gh})$, shortened at forcing changes and output times. Analytic tests include reflecting and inflow boundaries. The city mesh uses downward-sloping open ghosts at the outer edges and excludes mass entering from a ghost.

## Reproduction

The supplied [C prototype](../reference/rainprint_ref.c) predates this implementation. Compile it with a C compiler at high optimization, run it and save its standard output as a text file. Run `node scripts/parse-comparison.ts path-to-output.txt` to extract the comparison with classic hydrostatic reconstruction and the Froude-limited local-inertial scheme. The parser requires a successful run. The TypeScript gates run independently with `npm run bench`. The rough basin uses a deterministic pseudo-random placement of raised blocks. It is an analytical test fixture, separate from all NYC runs.

The [parameter register](../src/model/parameters.json) records units, values, sensitivity ranges and sources. A sensitivity range describes a possible perturbation, not a statistical confidence interval.

## Rain, cover and storage

The [data pipeline](DATA_SOURCES.md) converts rainfall to mm per minute. Within each minute the flux is uniform over space and time. A replay uses the hourly MRMS gauge-adjusted radar pixel at 183rd Street, with sub-hourly proportions from radar. Blank observations stay blank. An airport series and two scaled radar series probe the forcing separately. The design cases are uniform one-hour inputs. The Ida-like case uses the Central Park hourly depth as a stress test in Queens.

The [mesh builder](../src/model/hydrology.ts) assigns a material to each cell. Roofs are raised by a common routing height. The application draws the buildings with their mapped heights where available. On a coarsened grid, street cells retain the lowest street elevation. Otherwise mean ground is used and a roof is raised for at least half-cover in the absence of a drain. Roughness, storage and rates are area-weighted, with an intake ceiling of 360 mm/h in aggregation to prevent fast hard-surface depression filling from conferring unlimited intake on the soil fraction. A coarser simulation can change the connected flow paths.

Each step first supplies rain, then empties the subsurface bucket by up to $f_{out}\Delta t$. From the surface it takes the least of the water available, remaining storage and $f_{max}\Delta t$. Stored water includes depression storage. A roof or street without a practice has a small, rapidly filled bucket with zero percolation. A practice adds storage and drainage where specified. A constructed DEP asset contributes its reported practice area at the recorded point from its construction date. Drain-down is a local subsurface loss. The data do not identify a receiving pipe. The event starts with empty buckets. This can overstate intake in wet antecedent conditions.

## Two drainage models

**L0** removes up to the specified rate on roofs, streets and other hardscape after intake. The connected fraction is the area share of these surfaces. Effective loss is a calibration parameter. A nominal design intensity says little about the spare capacity of a specific street.

**L1** removes water only at mapped inlet cells. For depth $h$ at a nominal grate, clear perimeter $P$, open area $A$ and blocked fraction $b$, we implement the lesser of the two [FHWA sag-inlet ratings](https://highways.dot.gov/media/211721#page=138).

$$Q=(1-b)\sqrt{2gh}\min(0.37 P h,\ 0.67 A).$$

The perimeter excludes the curb side. The model multiplies by the number of basins mapped to a cell and limits capture to the water there. Requests are grouped by [estimated drainage basin](../src/model/drainage.ts). If their sum exceeds the product of connected catchment area and the capacity rate, each request is scaled by the same proportion to stay within the limit. There is no reverse flow in this level. A priority flood of the bare terrain defines the basin groups before fitting. The depth and area rules and all candidate settings are in the [frozen protocol](PROTOCOL.md).

The [B1 ledger](../results/budget.json) closes the volume of rainfall against final surface water, remaining bucket water, deep percolation, sewer capture and edge outflow. No water is counted twice. Depth removed by either process carries its share of the cell momentum. Clipping any negative depth fails a reference run.

## Calibration and prediction

For each of the four main storms, the setting chosen on the other three is applied to the omitted storm. Each storm has equal weight during selection regardless of its number of usable sensors. A separate selection on all events drives the map and proposed designs. The [protocol](PROTOCOL.md) lists the predeclared loss, tie breaks, minute sampling, spatial offset, handling of empty cells, duration integration and pooled statistics. The [experiment code](../scripts/observational.ts) uses one record for each distinct combination of setting, storm, forcing and mesh. The data include two small checks outside the search. Events in the archive are not an unbiased sample of dry and wet days.

The [WebGL2 solver](../src/gpu/solver.ts) keeps bed and depth separate. It writes single-precision render targets in a worker. A spatial reduction of characteristic speed sets the step. For L1 a compact list of inlet addresses lets each drainage region reduce its own demand. Separate CPU and GPU time steps test sensitivity to rounding and timing. Interactive comparisons label the coarser mesh and use the same grid for their two cases.

Long offline studies can use the [optional AVX2 kernel](../scripts/native/sweep.c) with the TypeScript driver, Float64 state and the same numerical scheme. The [L0](../results/acceleration.json) and [L1](../results/acceleration-l1.json) differential checks compare the results to the pure TypeScript path. The scalar path needs no native compiler. Published map files are compressed temporal differences of byte-valued centimetre frames where that reduces size. Peak and validation statistics come from the full-precision runs before display quantization.

## Outdoor hazard

The [FD2321 rating](https://assets.publishing.service.gov.uk/media/602bbc3de90e07055f646148/Flood_risks_to_people_-_Phase_2_Guidance_Document_Technical_report.pdf#page=74) uses the simultaneous flow and depth, $HR = h (|u| + 0.5) + DF$, with depth in metres and speed in m/s. The urban debris factor is one when depth reaches 0.25 m or speed exceeds 2 m/s and zero otherwise. At shared class boundaries we include 0.75 in moderate, 1.25 in significant, and 2.5 in significant. Higher values are extreme. The [sampler](../src/model/hazard.ts) keeps the maximum rating at one-minute instants in each cell. Brief surges may be missed. This UK index illustrates possible outdoor conditions and cannot establish travel safety in New York.

## From rain cells to impact

Where did the water in a flooded street come from? [Vercruysse et al.](https://doi.org/10.1016/j.jhydrol.2019.124038) studied source areas and [Iliadis et al.](https://doi.org/10.1016/j.jhydrol.2024.131113) connected them to the value of blue-green infrastructure. Experiments that switch off rainfall in turn test the consequence of removing a source. [Wilson and Coulthard](https://gmd.copernicus.org/articles/16/2415/2023/) showed how water tracers can identify contributions during one flood calculation. In Rainprint, a tag answers a composition question. Only a new hydraulic simulation can establish what a proposed intervention would change.

### Tag transport

The [particle observer](../src/model/particles.ts) reads the actual HLL mass fluxes without modifying them. A tag retains its rain cell forever. For a cell with surface depth $h$ after the source terms, the conditional probability of leaving through a face with signed outward unit discharge $F$ is

$$p = \frac{\max(0,F)\Delta t}{h\Delta x}.$$

The surface column is assumed well mixed at every step. Let $a$ be the depth just taken into the subsurface bucket and $b$ that removed by drains. One uniform draw on $[0,h+a+b)$ partitions the full column into $a$, $b$, the four positive exported depths and the remainder. This is equivalent to choosing a loss with its withdrawn volume fraction, then drawing from just the water still on the surface. An open face exports the tag permanently. Storage includes water that later percolates. We group it with soil uptake in the source-to-fate diagram.

P1 ports the supplied closed-basin test with 20 uniform releases at rainfall interval midpoints. With variable rainfall, the observer instead stratifies by **accumulated rain depth**. It shuffles the order of the rain cells and staggers releases through each stratum. Every cell gets the same number of equal-volume tags over the entire event. No tags arrive during a dry interval. Grouping active tags by position improves cache locality. A fixed pseudorandom seed makes a run repeatable. Individual paths are Monte Carlo realizations of cell mixing, not resolved trajectories of objects moving through a gutter.

### What is counted

At the minute of greatest harmful volume, mark each non-roof cell bordering an included building on a face with at least 12 inches of water. Count its entire water column once, even when several buildings share the cell. Every tag in that column credits the block and surface where it originated. We use the same threshold and area as the hydraulic indicator. On coarse previews, multiply by the open fraction of a receiving cell and sample one fine land-cover cell per origin tag.

For concentration, rank source blocks in descending order of harmful volume **per square metre**. The curve accumulates both source area and volume, including the zero-contribution part of the domain. The halfway point includes the whole block that crosses 50%. These are approximate block assignments for land outside buildings. A block's contribution is neither a statement about its residents nor a prediction of damage.

The complete tag population supplies the block calculation and end-of-window fate totals. A separate random sample without replacement supplies the map, keeping the download small. We store positions at recorded instants, compress integer moves, and use the nearest instant for an inquiry. Starting with a 24 m radius, the inquiry expands to 40, 64 or 96 m if needed to find 36 or more tags. It reports its actual time, radius and sample count. Surface and block shares include every match. The display favors longer paths among those matches when it must thin the drawing. Straight segments connect sampled positions. They do not locate a pipe, private drain or opening in a structure.

### Reading an individual rainprint

Each tag carries one equal volume. Over the whole storm every cell receives one tag per rainfall stratum. A deterministic shuffled order staggers releases inside each stratum. A tag can move across a face, stay, infiltrate, enter an inlet or leave through the domain edge. Withdrawal and flux decisions use one combined volume budget for the step. The draw spans pre-withdrawal depth. First test soil and inlet loss depths, then each outward flux times the step length divided by cell width. Unallocated probability means the tag stays. The [tag source](../src/model/particles.ts) and the [P1 check](../results/tagging.json) are independent of the renderer.

Clicking a point looks up an equal-probability sample of trajectories at the nearest saved time. The initial search radius is 24 m. If fewer than 36 tags are present the search widens to 40, 64 or 96 m. The display reports the support and sample size, including small samples. Nearby depressions can enter the circle. Percentages use every matching tag. To show where distant flows enter, the drawing favors longer routes among at most 72 paths. Segments are straight links between saved positions and may cut across a corner. Markers animate in the direction of transport at an illustrative speed. Origin distance is a straight line to the query point.

The independent browser calculation repeats the equations in a Worker on a 32 m mesh, with 32 time strata per cell. It advances every tag on every step up to the selected time and retains at most 33 states for visualization. Source classes on that grid use a uniform sample of the fine cells within each larger one. Fine gaps and local flow directions disappear in that preview.

The block view uses **all** tags occupying cells at least 12 inches deep along building perimeters at the minute of greatest simultaneous exposed volume. Each cell counts once, weighted by non-roof area. The concentration curve orders blocks by traced volume per square metre and accumulates their areas, including blocks with zero contribution. The map and table use total volume by block. The flow diagram counts the final fate of all storm tags, including any still on the surface. Its soil and storage category combines unemptied buckets with water already lost to soil. Sewer return cannot be inferred from one-way L1 losses.

Research on flood-source mapping precedes this tool. See [Vercruysse and colleagues and Iliadis and colleagues](REFERENCES.md). To our knowledge the distinctive combination here is single-run tag accounting with interactive queries and design screening in the browser. Tags track water under a given flow field. Altering storage changes that field, so avoided flooding requires a new hydraulic run.
