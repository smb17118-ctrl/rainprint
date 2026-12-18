# Software and assets

Rainprint code is under the [MIT license](../LICENSE). The prototype has its original attribution. The bundled data have [separate attribution and terms](DATA_SOURCES.md). This software has no official affiliation with or endorsement by the public agencies or researchers named here.

- Rendering uses [Three.js](https://github.com/mrdoob/three.js) and its polygon triangulation utility. Compression uses [fflate](https://github.com/101arrowz/fflate). Both are MIT-licensed.
- [Inter](https://github.com/rsms/inter) and [IBM Plex Mono](https://github.com/IBM/plex) are packaged by [Fontsource](https://fontsource.org/) and distributed under the SIL Open Font License. Original font and runtime notices accompany the web build.
- [Vite](https://vite.dev/), [TypeScript](https://www.typescriptlang.org/), [Playwright](https://playwright.dev/), [Prettier](https://prettier.io/) and [Koffi](https://koffi.dev/) support the build and tests. [Zig](https://ziglang.org/) can compile the C prototype and optional numerical accelerator. Exact application versions are in the [lockfile](../package-lock.json).
- The [Python pipeline](../data-pipeline/requirements.txt) uses NumPy, SciPy, Shapely, pyproj, Rasterio and Requests. GDAL, GEOS and PROJ provide underlying geospatial operations. The private media workflow uses Playwright, FFmpeg via imageio-ffmpeg, and local rendering of the application. No third-party music or stock illustrations.
- The logo, interface icons, shaders and programmatic graphics are original to this implementation.
