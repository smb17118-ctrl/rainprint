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

## Verification

`npm test` exercises partial and full cells of every practice. It checks coordinate controls against the scenario extent and sensor locations, polyline handles and metre vertices, closed ring orientation and all cost bands. Run `npm run check:cad` with the data environment available to open a separate mixed-practice test plan with the existing GDAL driver. This uses the GDAL shared library included with the Windows Rasterio wheel or a system GDAL installation. For an exported real plan with a common file stem, run `python data-pipeline/check_plan.py path/to/stem`. It reads the DXF, projects the GeoJSON back through PROJ and reconciles the schedule. This check does not establish engineering feasibility.

The drawings support planning and discussion. Have a professional survey and design team verify topography, drainage capacity, utilities, detailed quantities, approvals and safety before any physical work.
