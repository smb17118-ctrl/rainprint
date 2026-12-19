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

The [WebGL2 solver](../src/gpu/solver.ts) keeps bed and depth separate. It writes single-precision render targets in a worker. A spatial maximum of characteristic speed sets every step. For L1 a compact list of inlet addresses lets each drainage region reduce its own demand. Separate CPU and GPU clocks test sensitivity to rounding and timing. Interactive comparisons label the coarser mesh and use the same grid for both cases.

The last texel of the speed reduction stores the step, maximum speed, seconds left in the current rain interval and highest fraction of the CFL bound used. Inlets and flow use that same step. With $t$ seconds left and an absolute step cap $D$, at least $\lfloor t/D\rfloor$ whole steps fit. The CPU can send that many updates before reading the remaining time. Below one maximum step it checks after each update. The GPU still recomputes the limiting speed at every step and truncates at the minute boundary. We check progress and allow a relative rounding tolerance of $10^{-5}$ on the ratio to the limit in single precision. The scheduled GPU test separately supplies the recorded reference steps to isolate arithmetic differences.

Long offline studies can use the [optional AVX2 kernel](../scripts/native/sweep.c) with the TypeScript driver, Float64 state and the same numerical scheme. The [L0](../results/acceleration.json) and [L1](../results/acceleration-l1.json) differential checks compare the results to the pure TypeScript path. The scalar path needs no native compiler. Peak and validation statistics come from the full-precision runs before display quantization.

### From model cells to map frames

[Display frames](../src/model/frames.ts) store depth in whole centimetres. A file can hold absolute values, differences from the previous time, or plan differences relative to the baseline at the same minute. Where times differ, the predictor uses the two bracketing baseline frames. The encoder and decoder use the same interpolation and integer rounding. Arithmetic on the stored differences wraps modulo 256, which preserves the full range of the displayed depths.

To avoid inflating long arrays of zeros while the map starts, the [encoder](../src/model/sparse.ts) can count consecutive unchanged cells and assign a single byte to small positive or negative changes before gzip. The file header distinguishes ordinary (`RNP`) from run-coded (`RNS`) payloads. The [packer](../scripts/reference-suite.ts) reads each output back and compares every time and cell byte against the original display stack. The [replay tests](../tests/replay.test.ts) include extra peak times and byte wrap. The [compression tests](../tests/sparse.test.ts) exercise every byte value and damaged inputs.

## Outdoor hazard

The [FD2321 rating](https://assets.publishing.service.gov.uk/media/602bbc3de90e07055f646148/Flood_risks_to_people_-_Phase_2_Guidance_Document_Technical_report.pdf#page=74) uses the simultaneous flow and depth, $HR = h (|u| + 0.5) + DF$, with depth in metres and speed in m/s. The urban debris factor is one when depth reaches 0.25 m or speed exceeds 2 m/s and zero otherwise. At shared class boundaries we include 0.75 in moderate, 1.25 in significant, and 2.5 in significant. Higher values are extreme. The [sampler](../src/model/hazard.ts) keeps the maximum rating at one-minute instants in each cell. Brief surges may be missed. This UK index illustrates possible outdoor conditions and cannot establish travel safety in New York.

## From rain cells to impact

Where did the water in a flooded street come from? [Vercruysse et al.](https://doi.org/10.1016/j.jhydrol.2019.124038) studied source areas and [Iliadis et al.](https://doi.org/10.1016/j.jhydrol.2024.131113) connected them to the value of blue-green infrastructure. Experiments that switch off rainfall in turn test the consequence of removing a source. [Wilson and Coulthard](https://gmd.copernicus.org/articles/16/2415/2023/) showed how water tracers can identify contributions during one flood calculation. In Rainprint, a tag answers a composition question. Only a new hydraulic simulation can establish what a proposed intervention would change.

### Tag transport

The [particle observer](../src/model/particles.ts) reads the actual HLL mass fluxes without modifying them. A tag retains its rain cell forever. For a cell with surface depth $h$ after the source terms, the conditional probability of leaving through a face with signed outward unit discharge $F$ is

$$p = \frac{\max(0,F)\Delta t}{h\Delta x}.$$

The surface column is assumed well mixed at every step. Let $a$ be the depth just taken into the subsurface bucket and $b$ that removed by drains. One uniform draw on $[0,h+a+b)$ partitions the full column into $a$, $b$, the four positive exported depths and the remainder. This is equivalent to choosing a loss with its withdrawn volume fraction, then drawing from just the water still on the surface. An open face exports the tag permanently. Storage includes water that later percolates. We group it with soil uptake in the source-to-fate diagram.

[P1](../results/tagging.json) ports the supplied closed-basin test with 20 uniform releases at rainfall interval midpoints. With variable rainfall, the observer instead stratifies by **accumulated rain depth**. It shuffles the order of the rain cells and staggers releases through each stratum. Every cell gets the same number of equal-volume tags over the entire event. No tags arrive during a dry interval. Grouping active tags by position improves cache locality. A fixed pseudorandom seed makes a run repeatable. Each Monte Carlo path represents one possible movement under cell mixing.

### What is counted

At the minute of greatest harmful volume, mark each non-roof cell bordering an included building on a face with at least 12 inches of water. Count its entire water column once, even when several buildings share the cell. Every tag in that column credits the block and surface where it originated. We use the same threshold and area as the hydraulic indicator. On coarse previews, multiply by the open fraction of a receiving cell and sample one fine land-cover cell per origin tag.

For concentration, rank source blocks in descending order of harmful volume **per square metre**. The curve accumulates both source area and volume, including the zero-contribution part of the domain. The halfway point includes the whole block that crosses 50%. These are approximate block assignments for land outside buildings. A block's contribution is neither a statement about its residents nor a prediction of damage.

The map and table use total volume by block. The flow diagram counts the final fate of all storm tags, including any still on the surface. Its soil and storage category combines unemptied buckets with water already lost to soil. One-way L1 drainage cannot account for sewer return.

### Reading an individual rainprint

A click looks up an equal-probability sample of paths without replacement at the nearest saved time. [The archive](../scripts/pack-tracks.ts) compresses integer moves over the grid. The initial search radius is 24 m. If fewer than 36 sampled tags are present, the search widens to 40, 64 or 96 m. The display reports the time, radius and number of matching tags. A circle may include nearby depressions. Distance to origin is the straight line from a rain cell to the selected point.

For each sensor at the recorded peak, we store an additional [count from every modeled tag](../scripts/spot-census.ts) inside that same circle. If a sensor series is missing, this query uses the time of simulated peak exposure. The full count replaces the sample only when center, radius and archived minute all match. See [the paired counts and differences](TRACE.md). Other archived locations and minutes use every match in the sample. The drawing favors longer routes among at most 72 paths. Straight links between saved positions can cut across a corner. Markers animate in the direction of transport at an illustrative speed.

The independent browser calculation repeats the equations in a Worker on a 32 m mesh, with 32 rainfall strata per cell. It advances every tag on each step up to the selected time and retains at most 33 states for visualization. Source classes on that grid use a uniform sample of the fine cells within each larger one. Fine gaps and local flow directions disappear in that preview.

To our knowledge, the contribution here is connecting single-run tag accounting to interactive origin queries, priced designs and hydraulic reruns in a browser.

## From exposure to a project list

For an event with one-minute output times $t$, the design objective is

$$
V=\max_t \sum_{i \in B} A_i\,h_i(t)\,\mathbf{1}[h_i(t)\geq0.3048\,\mathrm{m}].
$$

Here $B$ is the union of exterior perimeter cells. $A_i$ is the open part of the cell. The sum includes the whole water column in a qualifying cell. Two buildings sharing a wet cell do not double the volume. A building count, by contrast, can include both footprints. The maximum of the simultaneous sum can be much smaller than the sum of each cell's maximum. Report the signed difference $V_\text{base}-V_\text{plan}$ on one mesh, letting each run find its own time of maximum exposure.

The [selection protocol](OPTIMIZATION.md) groups eligible cells by approximate block and practice. For each group, rank the estimated intercepted volume per dollar, counting a tag once for each distinct cell it visits before the peak. A separate source-only ranking and a through-flow ranking test alternatives. Cap estimated capture at local storage. These scores nominate candidate sites and can overlap. A full May simulation on the planning grid decides whether to add a proposed increment. We accept the largest positive reduction per dollar, retain rejected trials and repeat to the ceiling. The same sequence supplies the smaller budget option. The sewer alternative buys additional capacity at the same central cost. It cannot bypass inlet limits. The [design comparison](DESIGN_RESULTS.md) reports the random placements, enumeration on a small subset and available fine-grid outcomes.

We fix the sites before re-running each storm. The performance estimate for the built plan comes from that paired run. The coarse search and the fine reference can disagree, even about the sign of the effect. No site was moved after checking the reference runs. The highest-valued opportunity need not be buildable. A roof of adequate area may be structurally unsuitable and a surface project may conflict with utilities.

## Reading a storm window

At each saved minute, let $V(t)$ be the volume of water in building-perimeter cells at least one foot deep. A plan's peak cut is $\max_t V_{base}(t)-\max_t V_{plan}(t)$. These two maxima may occur at different times. The simultaneous cut $V_{base}(t)-V_{plan}(t)$ can be negative even when the separate peaks give a positive cut. The [time comparison](DESIGN_RESULTS.md#does-duration-change-the-comparison) also reports the largest adverse interval at a common minute.

For duration, integrate the same difference by trapezoids in hours. This gives relief in cubic meter-hours. One cubic meter remaining for two hours counts as much as two cubic meters for one hour. Water can move between counted cells, so this integral cannot be used to size a tank. A one-minute sample can miss a shorter fluctuation.

The [dry-period check](AFTER_RAIN_RESULTS.md) keeps the original design rainfall. Each layout starts dry and the same GPU simulation continues after the rain stops. It retains velocities, surface water, soil and facility state, and hydraulic time. The first hour is checked against its own Float64 reference. The comparison uses the GPU baseline for every GPU plan. When the full-budget options exchange the lead on duration, the reported minute is the first one after the last tied or opposing cumulative result, counted from the start of rainfall. This is a diagnostic of the time window. It does not predict a field response time.

## Sizing, loss estimates and the price basis

- For a practice covering $Q$ square metres with effective storage depth $d$ metres, the incremental volume is $S=Qd$. Divide by the assumed emptying period in seconds to get the constant outlet rate required. The drawdown column checks the implied duration against the assumed limit. It cannot verify that an outlet of this capacity exists. Field infiltration, head, drawdown testing and an outlet design are still required.
- A sewer quantity is in metres. Full circular conduit discharge follows $Q_f=A(D/4)^{2/3}\sqrt{S_0}/n$. Prorate the flow by equivalent upgraded length and the assumed link length. This is extra regional capacity in a screening model. Its value depends on the actual downstream network.
- For each low, central and high price case, multiply rated quantity by that case's unit price. Multiply each line's capital by the corresponding annual maintenance percentage before summing. These are planning-level, order-of-magnitude amounts. See the [sizing and price basis](COSTS.md) for source projects, engineering assumptions and the [parameter register](../src/model/parameters.json) for the numerical inputs.
- The [damage calculation](ECONOMICS.md) applies published residential and commercial curves to positive depths above assumed openings. Multiply the interpolated loss fraction by footprint area and the indexed maximum value per unit area. Compare the same openings and valuation basis in the baseline and plan. Negative avoided loss means an increase. This event comparison has no assigned annual probability.
