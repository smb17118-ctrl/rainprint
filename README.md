# Rainprint

**Every flood has a rainprint. Trace it. Fix it. Prove it.**

[Open the Hollis twin](https://smb17118-ctrl.github.io/rainprint/) · [Solver checks](results/analytical.json) · [Why this block](docs/CONTEXT.md)

![Replay of a cloudburst in Hollis, Queens, with street sensors and a model depth curve](docs/media/hero.png)

A browser-based stormwater study asks where to intercept rain before it collects beside homes in Hollis, Queens.

## Start with the street

The FloodNet sensor at 183rd Street and 90th Avenue [recorded 46.14 inches of water](results/observations.json) on May 20, 2026. Open the replay and move either time cursor. White shows FloodNet measurements. Blue shows the shallow-water solution. The model can miss the recession even when it gets close to a measured peak.

The latest research build uses mapped inlets. The [comparison protocol](docs/PROTOCOL.md) defines the test before any model is selected.

- **Trace** the measured rise at each sensor in the storm replay.
- **Fix** prices a site plan and runs a matched pair of coarse simulations on your device. Explore the [placement controls](docs/DESIGN_RESULTS.md).
- **Prove** compares depth curves with available observations and opens the numerical scorecard.

## Reproduce

Use Node.js 24 and npm. All processed data and the reference replay are included. No account or key is required.

```sh
npm ci
npx playwright install chromium --only-shell
npm run verify
npm run dev
```

Use `npm run e2e` after the production build or `npm run e2e:live` for the public site. See [Data sources](docs/DATA_SOURCES.md) to rebuild inputs from public records. Use `npm run analysis` for the full numerical study. This is a long offline computation. See the [selection protocol](docs/PROTOCOL.md) and [design experiment](docs/OPTIMIZATION.md).

## Evidence

| Question | Artifact |
| --- | --- |
| Does the solver preserve equilibrium and water volume? | [Independent tests](results/analytical.json) and [scheme comparison](results/comparison.json) |
| Do GPU and Float64 agree? | [Wet-cell and impact comparison](results/gpu.json) |
| Does the domain include the uphill basin? | [Drainage analysis](results/domain.json) and [underpass checks](results/crossings.json) |
| How do assumptions affect interpretation? | [Methods](docs/METHODS.md), [limitations](docs/LIMITATIONS.md) and [decisions](docs/DECISIONS.md) |

## Credits

{{AUTHOR}} · {{SCHOOL}}. Extensive AI assistance. An AI design phase supplied the concept, specification and Anthropic Claude reference prototype. OpenAI Codex implemented the software, pipeline, tests and materials at the student's direction. [Full disclosure](docs/AI_DISCLOSURE.md).

Credit to FloodNet at NYU and CUNY, NYC Open Data and City agencies, USGS, NOAA and the Iowa Environmental Mesonet. See [data provenance](docs/DATA_SOURCES.md), [literature](docs/REFERENCES.md) and [software notices](docs/NOTICES.md). [MIT](LICENSE) covers the project software. Data providers retain their terms.

Preliminary screening only. Do not use for construction or emergency decisions.
