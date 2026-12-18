# Engineering decisions

## December 18, 2026

- The supplied design prototype in `reference/rainprint_ref.c` is preserved byte for byte. Anthropic Claude wrote it during the design phase. It provides an independent execution target for the TypeScript and WebGL ports.
- Raw downloads, project-local tools, submission media and work notes stay outside the public Git history. Processed inputs and machine-readable results travel with the source.
- A requested pixel size from an elevation service cannot establish native accuracy. We fetched original USGS tiles, explicitly tested for NoData at the four points and used the older NYC survey where the newer Long Island campaign lacks coverage. The catalogue byte count for an older TIFF differed slightly from the actual file. We validate source hashes, dimensions, coverage and spatial reference.
- The 183rd Street profile appeared level on a 40 m transect. Extending the inspection to 125 m on either side exposed a spurious wall more than five metres high. The public works description identifies the underpass. We used its mapped street width and measured approach heights for the connection and repeated the basin analysis. See [crossing records](../results/crossings.json).
- A tax block outside a building is assigned by proximity to a PLUTO point. This approximation avoids requiring parcel polygons for redistribution. The published PLUTO table contains a text field for geometry, not a reliable parcel polygon layer. Full parcel review is required before site selection.
- The archived QC records are event profiles, with irregular gaps. We score available samples at their recorded times and preserve missing events as missing. The two small checks are not additional calibration storms. Rainfall is the 183rd Street MRMS pixel applied uniformly. Gauge coverage determines the airport comparison.
