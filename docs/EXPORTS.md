# Working with a Rainprint concept plan

All files describe the same model cells. The drawing reference is a short deterministic identifier for finding matching files. The reference changes when selected cells, practice, assumed fraction or block change. It is not an integrity check. The same plan can be evaluated against many storms without changing geometry.

## Spatial interpretation

- The grid is NAD83 / UTM zone 18N ([EPSG:26918](https://epsg.io/26918)) with metre coordinates. Cell zero is in the northwest corner. Rows advance south. The browser converts local offsets to eastings by adding the west bound and northings by subtracting from the north bound.
- A footprint is the **full 4 m screening cell**. A cell may receive only a fraction of the nominal work. In GeoJSON, use `share` and `quantity` to account for it. A sewer polygon identifies a cell credited with extra conveyance in a topographic pool. Its quantity is equivalent street length, not polygon area or a surveyed pipe alignment. The hydraulic model also aggregates these same cells for a live trial.
- Blocks are approximate groupings. Use the block code as a model identifier. These boundaries cannot establish ownership, frontage rights or precise construction locations.

## Files

**GeoJSON** uses [RFC 7946](https://www.rfc-editor.org/rfc/rfc7946) order, longitude then latitude. Features are closed, counterclockwise polygons. A quadratic interpolation through nine PROJ control points maps grid coordinates into decimal degrees. The [registration test](../results/registration.json) evaluates every possible grid corner after eight-decimal rounding. Its small round-trip residual measures this interpolation only. Terrain, map registration, horizontal datums and four-metre land classification have far larger uncertainty.

**DXF** is a text drawing in metre units with AutoCAD 2000 group codes. Open it in model space, use Zoom Extents and assign EPSG:26918 explicitly in GIS. The [GDAL DXF driver](https://gdal.org/en/stable/drivers/vector/dxf.html) treats drawings as ungeoreferenced. Each cell is a closed [lightweight polyline](https://help.autodesk.com/view/ACD/2026/ENU/?guid=GUID-748FC305-F3F2-4F74-825A-61F04D757A50). Names start with `RP_` followed by the practice key. Layers ending in `_PART` have reduced quantities. Coordinate values stay in grid metres even when the interactive display uses feet.

**CSV** groups quantities by block and practice. Storage is in cubic metres, the nominal drain-down outlet in litres per second, added trunk flow in cubic metres per second, and capital and annual maintenance in USD. Quantity uses square metres except for equivalent sewer length in metres. Add the amounts within each column. Do not total rates, drawdown hours or dissimilar quantity units. A blank drawdown means that the practice has no detention volume. See [costs and sizing](COSTS.md).

## Planning field visits

In the GeoJSON, `survey_group` joins locations for a first site review. For blue and green roof cells, one group covers the selected cells of one mapped building footprint. It can include both practices and separated parts of that footprint. For ground work, connect cells of the same practice through shared edges, even across block lines. A shared corner leaves two separate patches. A partial allowance counts as one touched cell. Only the funded share enters the quantities and costs.

The label uses `roof` or the ground practice key and the smallest selected cell number in that group. It is local to this drawing and can change when you edit the plan. `group_cells` gives the whole group size in cells. Count distinct group labels within a drawing to estimate the number of field checks. No label identifies an owner. A sewer patch locates a modeled allowance, with no surveyed alignment.

In a CSV row, `survey_groups` counts the distinct groups touched by that block and practice. A group can appear on multiple rows, so adding those counts can overstate the total. `isolated_cells` counts cells whose entire group contains just that one cell. `partial_cells` counts cells with a funded share below one. The [plan comparison](DESIGN_RESULTS.md#how-dispersed-is-the-work) uses the full GeoJSON grouping rule. Physical access, utility routes and grade changes can split or combine sites.

## Verification

`npm test` exercises partial and full cells of every practice. It checks coordinate controls against the scenario extent and sensor locations, polyline handles and metre vertices, closed ring orientation and all cost bands. Run `npm run check:cad` with the data environment available to open a separate mixed-practice test plan with the existing GDAL driver. This uses the GDAL shared library included with the Windows Rasterio wheel or a system GDAL installation. For an exported real plan with a common file stem, run `python data-pipeline/check_plan.py path/to/stem`. It reads the DXF, projects the GeoJSON back through PROJ and reconciles the schedule. It also reconstructs every survey group from plan cell IDs and the original building raster. This check does not establish engineering feasibility.

The drawings support planning and discussion. Have a professional survey and design team verify topography, drainage capacity, utilities, detailed quantities, approvals and safety before any physical work.

## Check a FloodNet comparison

In [Prove](https://smb17118-ctrl.github.io/rainprint/?show=prove), choose **Held out** or **Calibration**, then **This sensor**. Select a street to see its storms. An event date opens its curves. Under **Check the data** the browser creates three CSV files from the same study as the plots. The selected protocol applies to all files. Each includes every study sensor and main storm regardless of the row selected. Controls and design storms do not enter these scores.

Match rows on `protocol`, `event_id` and `sensor_number`. Check the street name and window start as well. Sensor numbers follow the order in the app. The training events are separated by a vertical bar. A held-out event must never appear in its own list. Calibration includes the plotted storm. Equal settings across protocols are possible. Event IDs use the UTC date at the start of each window. The files include both endpoints in UTC and in New York time with the offset for that date. Timestamps on readings use UTC. Depths use metric units in either interface setting, with original inches retained on the paired rows.

- **Peak checks CSV** has one row per window and sensor. A missing quality-controlled profile has status `no_qc_profile` and blank scoring fields. Filter to `paired` for hit rates. Average `error_m` for bias or its absolute value for MAE. Use the signed difference between model and FloodNet, divided by the measured peak, for relative error. Tolerance fields are inclusive. A dry prediction against a measured flood has no modeled peak time and misses the timing test.
- **Paired data CSV** includes only the published readings in the scoring windows. The original depth in inches and its conversion to meters are beside a linear interpolation of the modeled depth at the recorded second. Take the square root of the mean squared `error_m` within a profile to reproduce the depth RMSE. Long observation gaps are not filled with dry readings.
- **Model curves CSV** includes every saved sensor depth, including the initial state. Take the maximum of `model_m` and the first time it occurs if positive. The maximum can fall between observed timestamps, so taking the maximum of the paired rows may give another value. The minute ending at each timestamp received `previous_minute_rain_mm`. The initial state has no such interval. The uniform radar series repeats at each sensor. Sum it for just one sensor per event. A model curve can exist without a measured one.

The observations come from [FloodNet via NYC Open Data](DATA_SOURCES.md), and the predictions are Rainprint outputs. The maps use rounded depths. The CSVs draw on the underlying hydrographs in [the study file](../results/validation.json). See [the validation report](VALIDATION.md) for scoring and [the independent check](REPRODUCE.md#check-the-field-scores-separately) for a second implementation.
