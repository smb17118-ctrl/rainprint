# Reproduce a result

There are two useful starting points. The first checks the versioned experiment and runs the browser app. The second solves the storms again and can take many hours.

## Check the release

Use a Git checkout. The privacy and provenance tests inspect the tracked files. The project was tested with Node.js 24, npm and Playwright Chromium. Keep the package lock.

```sh
npm ci
npx playwright install chromium --only-shell
npm run verify
npm run e2e
```

The production build is in `dist/`. Serve it over HTTP. For development use `npm run dev`. GitHub Pages serves static output from the [verification workflow](../.github/workflows/verify.yml).

- `npm run verify` runs unit tests, analytical checks, water balance, particle transport, GPU comparisons, the claims audit and a production build. The numerical tests require a working WebGL2 float-rendering environment. The ordinary application can fall back to CPU work and saved maps.
- `npm run report` regenerates the [validation tables](VALIDATION.md), [hydrograph graphic](media/validation.svg), [siting comparison](DESIGN_RESULTS.md), [source accounting](TRACE.md) and [post-rain analysis](AFTER_RAIN_RESULTS.md) from the stored data. This skips the expensive hydraulic runs. Compare local changes with `git diff -- docs`.
- `npm run check:claims` resolves each numeric statement against its source, including the referenced public passages. See [how the checks work](CLAIMS.md).
- `node tests/entries.ts --live` tests the public links to `?show=tour`, `?show=trace`, `?show=plan`, `?show=compare`, `?show=prove` and `?show=report`. It pauses and resumes the tour, checks focus on keyboard navigation and saves desktop, phone and flat map views. Omit `--live` for a local production build with the featured plan and trace archive.
- `npm run e2e:live` visits the public deployment. To check the exact build after Pages deploys, append `-- --revision=` followed by its full commit SHA. GitHub Actions includes that value in a `rainprint-revision` meta tag. All three views must serve the same revision. It follows the entire timed tour on desktop, a phone viewport and a browser with WebGL disabled. For every chapter it checks for the expected display and captures a screenshot. The output is under `test-results/live/`. The local `npm run e2e` uses a preview server and writes under `test-results/local/`.

### Check the field scores separately

Run `python data-pipeline/check_validation.py` from the repository with Python 3.10 or later. It uses only the standard library. These calculations read the raw processed sensor profiles, the predeclared settings and the numerical hydrographs. They reconstruct every search loss and each fold’s selected model, then check minute threshold crossings, held-out peaks, timing, paired errors, threshold detections, calibration, the smaller controls and the recorded water balances. This verifies the scoring independently of the TypeScript code. It cannot check a surveying error or reproduce the flow equations independently. CI runs this command after the Node checks.

The [Prove view](https://smb17118-ctrl.github.io/rainprint/?show=prove) also lets you check the scoring in a spreadsheet. Use **This sensor** to see how the aggregate changes by street. Download the files under **Check the data** and follow the [calculation notes](EXPORTS.md#check-a-floodnet-comparison). The download buttons always use the protocol shown in the dialog.

## Follow a number

| Question                       | Starting point                                                                                              | Calculation                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| What did FloodNet observe?     | [Archived profiles](../public/scenarios/hollis/storms.json) and [event audit](../results/observations.json) | [Input definitions](DATA_SOURCES.md)                      |
| Which setting was selected?    | [Candidate losses](../results/search.json) and [frozen rules](PROTOCOL.md)                                  | [Selection and metrics](../src/model/validation.ts)       |
| How did an unseen storm score? | [Stored hydrographs](../results/validation-inputs.json) and [per-pair results](../results/validation.json)  | [Recompute scores](../scripts/observational.ts)           |
| Where did the water fall?      | [Tagged May run](../results/trace-2026-05-20.json)                                                          | [Volume and fate accounting](../src/model/rainprint.ts)   |
| What was purchased?            | [Plan ledger](../results/optimizer.json) and [randomized controls](../results/placements.json)              | [Sizing and pricing](../src/model/practices.ts)           |
| What changed on the fine grid? | [Per-storm metrics and checksums](../results/suite.json)                                                    | [Matched runs and packing](../scripts/reference-suite.ts) |

The reference replays combine full numerical summaries with compact maps. Never infer the peak volume or a duration from colors in a compressed frame. UI values come from the numerical summaries, sensor samples or explicitly labeled local calculations.

## Recompute the study

Retain the archived scenario for comparisons against this release. If the purpose is to refresh agency inputs, follow [the data rebuild](DATA_SOURCES.md) in a separate checkout. A new agency snapshot is a new experiment.

The default implementation uses TypeScript Float64. The long runs in this study use an optional vectorized implementation of the same inner loops. On x86-64 with AVX2, `npm run native` builds kernels with a local Clang, or Zig if its Python package is present in the project's `.venv`. The research machine used Zig 0.14.1. Set the environment variable `RAINPRINT_NATIVE` to `1` to use these kernels in the batch tools. The browser needs no native libraries.

```powershell
npm run native
$env:RAINPRINT_NATIVE = '1'
$env:RAINPRINT_JOBS = '3'
npm run analysis
```

On a POSIX shell the last three lines can be combined as `RAINPRINT_NATIVE=1 RAINPRINT_JOBS=3 npm run analysis`. To use the portable implementation, omit both environment assignments and the native build. `RAINPRINT_JOBS` limits concurrent jobs within the reference batch, not the number of fragments on the GPU. Run one coordinating process at a time for a given output set.

These are the individual stages of `npm run analysis`, in order.

| Command              | Work                                                                                                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run validate`   | Search the declared L0 and L1 grid, hold out each storm in turn, select the all-event calibration, simulate finalists and controls, score the forcing variants and write the evidence. `npm run calibrate` can also run the search alone. |
| `npm run trace`      | Replay the measured and design storms with volume tags. Store the sampled paths, all-tag accounting and May weights for design.                                                                                                           |
| `npm run design`     | Build eligible sites and a budget path with matched hydraulic simulations.                                                                                                                                                                |
| `npm run placements` | Recompute the equal-quantity random layouts and small exhaustive search.                                                                                                                                                                  |
| `npm run reference`  | Rerun the fixed portfolios and pack each compact scenario. An interrupted batch can reuse completed cases.                                                                                                                                |
| `npm run report`     | Regenerate the reports and figures.                                                                                                                                                                                                       |

The intermediate fields, frame sequences and particle snapshots in `.cache/` need substantially more space than the distributed assets. Use a fresh checkout or a separate cache when changing code, model settings or data. The reference runner checks an input signature, but that signature does not identify arbitrary code changes. Do not mix previously tagged paths with changed physics. Use [accelerator comparisons](../results/acceleration.json), [inlet checks](../results/acceleration-l1.json), [particle checks](../results/acceleration-tags.json) and [planning checks](../results/acceleration-planning.json) to interpret numerical differences. Floating-point order can affect the last digits and individual stochastic trajectories.

Run `npm run verify` again after regeneration. A change in values may invalidate a numerical claim, a checksum, a test of the archived inputs or a statement about which plan performed better. Inspect each difference before revising the evidence. GitHub Actions checks the release snapshot without running the entire search or refreshing agency data.

### Additional GPU comparisons

For the additional dry hours after the design rainfall, use the [continuation procedure](AFTER_RAIN.md#reproduction). The reference files for each design case must exist locally. `node scripts/recession-report.ts` checks the GPU results and writes the plot, tables and compact browser summary. Any change to the GPU, mesh, replay or drainage settings can invalidate the experiment. Rerun the affected simulations and regenerate the reports before updating the claims.

To check the existing dry follow-up without a graphics processor, run `python data-pipeline/check_after_rain.py`. This standalone reader matches each time series to its reference file, recomputes the errors available from the minute records, checks the numbers used in the browser and independently integrates exposure for each possible end minute. The comparison of peak rasters uses the recorded numerator and denominator. Repeating the underlying raster calculation requires the GPU procedure.

After the reference runs, `npm run gpu:full` regenerates the 4 m default-drainage CPU case and times its GPU replay. `npm run gpu:shipped` reads the 4 m moderate-storm CPU schedule from the selected L1 run and compares it with the GPU. These commands record the comparison in `results/`. A full-resolution adaptive comparison can then be run with `node tests/gpu.ts 1 --adaptive` or `node tests/gpu.ts 1 --inlets --adaptive`. The additional `--record` switch writes an adaptive result under a distinct name. Refresh `npm run report` when the measured results change. Record device information and keep driver and background load in mind when comparing elapsed times.

## Browser and export tests

Run the following against a fresh production build.

```sh
node tests/access.ts
node tests/evidence.ts
node tests/sensor-files.ts
node tests/clock.ts
node tests/decision.ts
node tests/recovery.ts
node tests/figures.ts
node tests/trace.ts --live
node tests/spot.ts
node tests/design.ts --full --solve
python data-pipeline/check_plan.py test-results/design/1440-trial
python data-pipeline/check_plan.py test-results/design/1060-trial
npm run e2e:sweep
node tests/report.ts
python data-pipeline/check_plan.py test-results/report/plan
node tests/tour.ts
node tests/tour.ts --compact
node tests/entries.ts
npm run e2e -- --trial
node tests/opening.ts
node tests/recovery.ts
node tests/load.ts --mbps=25 --n=3
node tests/load.ts --no-stream --name=portable
node tests/load.ts --engine=webkit --name=webkit
node tests/load.ts --engine=firefox --name=firefox
```

[Recovery tests](../tests/recovery.ts) serve the build locally. A browser exposing the WebGL context-loss test extension is required for those cases. They interrupt the map during a design comparison, tracing and editing, then check real overhead-map pixels, focus and continued use. Other cases make the local server return an error on specific assets and delay a storm request until the tour has begun. No failures are injected into the public site.

The [replay sweep](../tests/sweep.ts) uses the controls to try every archived plan without refreshing the tab. For each storm it reads the sensor peak, exposed buildings, basement count, road length, flooded area, exposure reduction and avoided damage. It checks the displayed values against that storm’s own baseline and plan files. It switches between US customary and metric units and keeps the prior plan selected when the next storm offers it. See `test-results/sweep/` for the checked pairs. Use `npm run e2e:sweep -- --live` for Pages, `--flat` for a flat map and `--partial` during an incremental data build. The default requires a complete set of replays.

The trace test's `--live` switch requests an independent local Worker calculation. The E2E live script is the one that visits GitHub Pages. The load test reports request and paint timings and checks size budgets. Results vary with network conditions, device load and drivers.

The tour tests use real pointer hit targets and check the boundaries of the map labels, comparison slider, captions and drawing. The compact set includes a 320 px phone and landscape orientations. The opening test holds back the terrain file and switches units while the sensor comparison is on screen. It checks that a request to start or cancel the tour survives the transition to the map. The load check uses a fresh browser context per view and checks that each large opening file appears once in the resource timings. The `presented` mark waits two animation frames after the first draw and controls become available. The test also switches units to exercise a real control. The 25 Mbps setting uses Chromium network emulation. Other engines use the local preview without throttling. Look under `test-results/load/` for the waterfall and screenshots. Add `--live` for Pages.

For a cross-engine check, install Chromium, Firefox and WebKit with Playwright and use `npm run browsers`. Add `-- --exports` to follow the extreme design through the dry follow-up, open the plan and download the standalone report and both schedules. The check compares the site and storm CSV files byte for byte across engines and screen sizes. To include local Chrome and Edge installations, use `npm run browsers -- --installed --exports`. WebKit coverage on another operating system cannot certify Safari on an actual iPhone. See [the export checks](EXPORTS.md) for independent CAD and projection checks.

## Rebuild the visual materials

Install [the separate video dependencies](../data-pipeline/requirements-video.txt) in the project virtual environment. The media builder starts a local preview of the actual twin and drives it with Playwright. The normal production build omits the deterministic camera clock. The local narration uses a pinned public voice model on first use. No cloud speech API, credentials or upload are involved.

- `npm run gallery` stages captioned views, a cover and an animated trace in `.cache/media/showcase/`. The maps, paths, plotted data and drawing come from the app. The loop freezes the camera and the water time while the reverse path reveal runs.
- `npm run video -- --board` captures the scene previews. `npm run video -- --audio-only` renders the local narration.
- `npm run video -- --stage` captures the complete frame sequence and stages both H.264 masters in `.cache/media/release/cuts/`. Add `--silent-only` to skip speech generation. Review the final encoded version, including captions, timing and audible speech.
- `npm run video` writes the movie files directly to the local ignored `submission/` folder. It does not publish anything.

The [cue sheet](../results/film.json), [capture driver](../scripts/cinema.ts), [caption layouts](../scripts/slate.ts), [voice provenance](NOTICES.md) and [AI disclosure](AI_DISCLOSURE.md) describe the production process.

### Film player

The public video and its self-contained player sit outside the application bundle. The chapter links work as media fragments even without scripting. The transcript follows the same timed source as the audio and burned captions. With scripts enabled, select any sentence to replay it.

After reviewing a render, run `npm run video:web` on the narrated master in `submission/`, or `npm run video:web -- --stage` for a staged master. This prepares `.cache/media/release/web/demo.mp4`, under 50 MB, with the original narration. A larger master receives a second H.264 encode with keyframes at the start of each caption. The script decodes both versions, verifies the frame counts and compares the AAC streams. Review the result and copy it to `public/demo.mp4`. Run `node scripts/watch.ts`, `npm run verify` and `node tests/watch.ts`. The last check uses a browser with H.264 and AAC playback. It checks every caption and timestamp, starts playback, jumps between all chapters and captures three layouts. Use `--edge` to run on an installed Edge browser and `--live` for the published page. The claims check catches differences between the page and the recorded cue sheet.
