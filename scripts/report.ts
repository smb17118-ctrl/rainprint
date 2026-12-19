import { existsSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { json, localSite } from './local-site.ts'
import { eventWindow } from '../src/model/event-time.ts'
import { peakCheck } from '../src/model/peak-check.ts'
import { profileFit } from '../src/model/profile-fit.ts'
import { profileFigure } from '../src/view/profiles.ts'
import { efficiencyText } from '../src/view/format.ts'
import { writeDesignReport } from './design-report.ts'
import { writeExtension } from './recession-report.ts'
import { writeTraceReport } from './trace-report.ts'
import type { Suite } from '../src/model/summary.ts'
import type { Study } from './observational.ts'
import type { Pair, pool, summarize } from '../src/model/validation.ts'
import { candidateKey } from '../src/model/protocol.ts'
import type { Candidate } from '../src/model/hydrology.ts'
import type analytical from '../results/analytical.json'
import type comparison from '../results/comparison.json'
import type gpu from '../results/gpu.json'
import type budget from '../results/budget.json'

type Metrics = ReturnType<typeof pool>
type Group = ReturnType<typeof summarize>
const d = (n: number | null, p = 2) => (n === null ? '—' : n.toFixed(p))
const pct = (v: number | null, p = 1) => (v === null ? '—' : d(v * 100, p) + '%')
const sci = (v: number) => v.toExponential(2)
const decision = (v: boolean) => (v ? 'Pass' : 'Fail')
function table(head: string[], body: (string | number)[][]) {
  return [
    '| ' + head.join(' | ') + ' |',
    '| ' + head.map(() => '---').join(' | ') + ' |',
    ...body.map((r) => '| ' + r.join(' | ') + ' |'),
  ].join('\n')
}
const name = (c: Candidate) => candidateKey(c)
const fraction = (a: number, n: number) => a + '/' + n + ' (' + pct(a / n) + ')'
const scoreRow = (label: string, v: Metrics) => [
  label,
  v.count,
  d(v.mae, 3),
  pct(v.mape),
  d(v.timeMae, 1),
  efficiencyText(v.nse, 3),
  fraction(v.depthHits, v.count),
  fraction(v.timeHits, v.count),
]
const summaryHead = [
  'Set',
  'Pairs',
  'Peak MAE m',
  'Peak MAPE',
  'Time MAE min',
  'Pooled NSE',
  'Peak ±30%',
  'Time ±15 min',
]
const useful = (g: Group, id: string, k: number) =>
  g.pairs.find((p) => p.storm === id && p.sensor === k)
function gateReport() {
  const a = json<typeof analytical>('results/analytical.json')
  const c = json<typeof comparison>('results/comparison.json')
  const b = json<typeof budget>('results/budget.json')
  const g = json<typeof gpu>('results/gpu.json')
  const g1 = json<typeof gpu & { drainage: Candidate }>('results/gpu-l1.json')
  const extra = ['gpu-4m', 'gpu-4m-adaptive', 'gpu-4m-l1', 'gpu-4m-l1-adaptive']
    .filter((k) => existsSync('results/' + k + '.json'))
    .map((k) => ({ k, value: json<typeof gpu & { drainage: Candidate }>('results/' + k + '.json') }))
  const extraLinks = extra
    .map(
      ({ k, value: t }) =>
        ' · [' +
        t.dx +
        ' m ' +
        t.drainage.level +
        ' ' +
        (t.independent ? 'adaptive' : 'scheduled') +
        '](../results/' +
        k +
        '.json)',
    )
    .join('')
  const timings = extra
    .map(
      ({ value: t }) =>
        t.drainage.level +
        ' (' +
        (t.independent ? 'adaptive' : 'scheduled') +
        ') ' +
        (t.seconds < 60 ? 'met' : 'missed') +
        ' the one-minute target at ' +
        d(t.seconds) +
        ' s.',
    )
    .join(' ')
  const extraInlet = extra.find(({ value }) => value.drainage.level === 'L1')?.value.drainage
  const fitted = extraInlet
    ? ' At full resolution the inlet test uses the selected ' +
      extraInlet.capacity +
      ' mm/h and ' +
      pct(extraInlet.clog!, 0) +
      ' effective obstruction.'
    : ''
  const trace = existsSync('results/tagging.json')
    ? json<{ pass: boolean; relative: number; r2: number; pondedError: number }>('results/tagging.json')
    : null
  const bench = [
    [
      'A1',
      'Rough lake at rest',
      'Both < 1e-10',
      sci(a.A1.maxQ) + ' m²/s, ' + sci(a.A1.maxStage) + ' m',
      decision(a.A1.pass),
    ],
    [
      'A2',
      'Rain on blocks',
      'Mass < 1e-10, no clipping or invalid depths',
      sci(a.A2.error) + ', ' + a.A2.clippedM3 + ' m³ clipped, ' + a.A2.bad + ' invalid',
      decision(a.A2.pass),
    ],
    ['A3a', 'Subcritical street', 'Error < 1%', pct(a.A3a.error, 3), decision(a.A3a.pass)],
    ['A3b', 'Supercritical street', 'Error < 15%', pct(a.A3b.error, 3), decision(a.A3b.pass)],
    [
      'A4',
      'Kinematic plane',
      'NSE by case, equilibrium error < 0.5%',
      'Largest discharge error ' +
        pct(Math.max(...a.A4.rows.map((v) => Math.abs(v.equilibriumError))), 3),
      decision(a.A4.pass),
    ],
    [
      'A5',
      'Wet and dry dam breaks',
      'L1 depth error < 1% of reservoir head',
      pct(a.A5.wet, 3) + ' wet, ' + pct(a.A5.dry, 3) + ' dry',
      decision(a.A5.pass),
    ],
    ['A6', 'Transpose', 'Difference < 1e-10', sci(a.A6.error), decision(a.A6.pass)],
    [
      'B1',
      'Open boundary, storage and real inlet pools',
      'Relative closure < 1e-9',
      sci(b.budget.relative),
      decision(b.pass),
    ],
    ...(trace
      ? [
          [
            'P1',
            'Tagging into 32 m zones',
            'Total ±0.5%, R² ≥ 0.995, ponds ±2%',
            pct(trace.relative, 3) +
              ' total, R² ' +
              d(trace.r2, 5) +
              ', ' +
              pct(trace.pondedError, 3) +
              ' ponds',
            decision(trace.pass),
          ],
        ]
      : []),
    [
      'G1',
      'Adaptive GPU, L0',
      'Map ≤ 2%, each KPI ≤ 2%, volume ≤ 0.5%',
      pct(g.mapError, 6) + ', ' + pct(g.maxKpi, 6) + ', ' + pct(g.volumeError, 6),
      decision(g.pass),
    ],
    [
      'G1',
      'Adaptive GPU, L1',
      'Map ≤ 2%, each KPI ≤ 2%, volume ≤ 0.5%',
      pct(g1.mapError, 6) + ', ' + pct(g1.maxKpi, 6) + ', ' + pct(g1.volumeError, 6),
      decision(g1.pass),
    ],
  ]
  const scheme = [0.005, 0.02, 0.05, 0.1].map((s) => {
    const rows = c.A4.filter((r) => r.slope === s)
    return [
      s,
      ...(['chen', 'audusse', 'inertial'] as const).map((f) => rows.map((r) => d(r[f], 4)).join(' / ')),
    ]
  })
  const gpuRow = (g: typeof gpu, level: string) => [
    level,
    g.dx,
    g.independent ? 'adaptive' : 'Float64 schedule',
    g.steps,
    g.cells,
    d(g.seconds),
    pct(g.mapError, 6),
    pct(g.maxKpi, 6),
    pct(g.volumeError, 6),
    decision(g.pass),
  ]
  return `## Solver verification

${table(['Gate', 'Test', 'Requirement', 'Measured', 'Result'], bench)}

B1 applies ${b.storm.toLowerCase()} to all ${b.inlets.toLocaleString('en-US')} mapped inlets. Capture was capped on ${b.limitedSteps} of ${b.steps} steps. The check accounts for infiltrated water once, as deep percolation plus the amount still in the subsurface bucket.

${table(
  ['Water balance component', 'm³'],
  Object.entries(b.budget)
    .filter(([k]) => k !== 'relative')
    .map(([k, v]) => [k, d(v, 5)]),
)}

### A4 and scheme choice

${table(
  ['Slope', 'Cell m', 'Model NSE', 'Minimum NSE', 'Equilibrium error'],
  a.A4.rows.map((v) => [
    v.slope,
    v.dx,
    d(v.efficiency, 4),
    v.target === null ? 'diagnostic' : d(v.target),
    pct(v.equilibriumError, 3),
  ]),
)}

On the 4 m mesh, thin sheet flow at a 5% slope concentrates too slowly. NSE is ${d(a.A4.rows.find((r) => r.slope === 0.05 && r.dx === 4)!.efficiency, 4)} there. The 5% gate is expressly at 1 m. At 10% none of the methods should be relied on for the timing of thin overland flow on a coarse grid.

The [original C comparison](../results/comparison.json) lists NSE at 1 / 2 / 4 m. At a 5% slope the supercritical normal-depth errors at 4 m were ${c.A3.filter(
    (v) => v.slope === 0.05,
  )
    .map((v) => v.method + ' ' + d(v.percent) + '%')
    .join(
      ', ',
    )}. This is why the application uses HLL with Chen–Noelle even though local inertia does well on gentle planes.

${table(['Slope', 'HLL + Chen–Noelle', 'HLL + Audusse', 'Local inertia, Fr ≤ 1'], scheme)}

### G1 on the full Hollis extent

The hour uses ${d(g.mm / 25.4)} in/h. L0 uses its default capacity. The ${g1.dx} m L1 test uses ${g1.drainage.capacity} mm/h with ${pct(g1.drainage.clog!, 0)} obstruction.${fitted} The map error divides the sum of absolute peak differences by the sum of reference peaks over the union of cells exceeding 5 cm. Volume compares the final surface volume. KPIs include all threshold counts, residential and basement counts, peak area, road length, harmful volume, peak surface volume and all four sensor peaks. G1 reads each sensor from the maximum over all solver steps on both devices. The field comparison and public gauge plots instead use minute samples. The extended comparisons also include the hazard areas and damage estimates.

${table(['Drain', 'Cell m', 'Time steps', 'Steps', 'Wet cells', 'GPU seconds', 'Wet map', 'Worst KPI', 'Volume', 'Gate'], [gpuRow(g, 'L0'), gpuRow(g1, 'L1'), ...extra.map(({ value: t }) => gpuRow(t, t.drainage.level))])}

The measured WebGL renderer was ${g.renderer}. The timed section includes GPU execution, readbacks, minute-level metrics and the final peak map. It excludes downloading the scenario and compiling the program. Adaptive runs find the maximum characteristic speed before every step and keep the remaining time on the GPU. Scheduled runs use the CPU step history for this exact scenario and sample the stability bound every 128 steps. Only the adaptive measurements represent choosing the next time step on the fly.

${timings} A successful accuracy check is independent of this performance target. See [how to reproduce a run](REPRODUCE.md).

[Analytical values](../results/analytical.json) · [B1 ledger](../results/budget.json) · [L0 GPU](../results/gpu.json) · [L1 GPU](../results/gpu-l1.json)${extraLinks}${trace ? ' · [Tagging](../results/tagging.json)' : ''}`
}
function peakComparison(v: Study) {
  const c = peakCheck(v.held.pairs)
  const line = (title: string, h: typeof c.pooled) => [
    title,
    h.count,
    d(h.modelMae, 3),
    d(h.medianMae, 3),
    d(h.bias, 3),
    h.below,
    h.closer,
  ]
  return `### Would a typical peak be enough?

For each held-out sensor and storm, predict the median peak measured by that sensor in the other main storms. Average the middle two peaks when the count is even. Missing profiles and small control events contribute nothing. This comparator uses no information about rainfall in the test storm. The hydraulic model uses the storm’s recorded rainfall.

${table(
  ['Sensor', 'Pairs', 'Model MAE m', 'Median MAE m', 'Model bias m', 'Model too low', 'Model closer'],
  [line('All', c.pooled), ...c.sensors.map((h) => line(v.sensors[h.sensor], h))],
)}

MAE measures absolute peak error. Bias is the signed average of modeled minus measured peaks. “Model closer” counts strictly smaller absolute errors, with ${c.pooled.ties} ties overall. Repeated underestimates warrant checking the local elevation datum, the inlet condition and the possibility of surcharging pipes before relying on a design comparison there.

This is an exploratory comparison added after the search. It changes no settings, event selection or score. The other storms can include later dates, and only a few events enter each median. Treat both estimates as retrospective. [Individual comparisons and training peaks](../results/peak-check.json).`
}
function group(title: string, g: Group, names: string[]) {
  const p = g.pooled
  const fit = profileFit(g.pairs)
  const matrix = (row: Pair) => [
    row.storm,
    row.sensor + 1,
    row.setting,
    d(row.measured, 3),
    d(row.model, 3),
    d(row.difference, 3),
    pct(row.relative),
    d(row.timing, 1),
    efficiencyText(row.nse, 3),
    row.samples,
  ]
  const both = (a: number, b: number) => d(a, 1) + ' / ' + d(b, 1)
  return `### ${title}

${table(summaryHead, [scoreRow('All', p), ...g.sensors.map((s) => scoreRow(names[s.sensor], s))])}

Mean signed peak error ${d(p.bias, 3)} m (${pct(p.signedRelative)}). Mean signed peak-time error ${d(p.meanTiming, 1)} min over ${p.timingCount} timed pairs. Pooled RMSE ${d(p.rmse, 3)} m over ${p.samples} paired instants.

**How well did the curves track each flood?** ${fit.worse} of ${fit.scored} profiles with a defined Nash–Sutcliffe efficiency (NSE) had a negative score. A constant line at that profile’s measured mean would have made less squared error. As a diagnostic, keeping the same model error but centering observations separately within each profile gives an efficiency of **${efficiencyText(fit.withinNse, 3)}**.

${table(['Date', 'Sensor', 'Setting', 'Observed m', 'Model m', 'Error m', 'Error %', 'Δt min', 'NSE', 'Samples'], g.pairs.map(matrix))}

Durations below give observed / modeled minutes. Positive peak-time error means the model peaked late. An em dash indicates unavailable data.

${table(
  ['Date', 'Sensor', '≥4 in', '≥12 in', '≥24 in', '4 / 12 / 24 in classification'],
  g.pairs.map((r) => [
    r.storm,
    r.sensor + 1,
    ...r.durations.map((x) => both(x.observed, x.modeled)),
    r.durations
      .map((x) => (x.seen ? (x.forecast ? 'TP' : 'FN') : x.forecast ? 'FP' : 'TN'))
      .join(' / '),
  ]),
)}

${table(
  [
    'Threshold',
    'Mean minutes, obs / model',
    'MAE min',
    'TP',
    'FN',
    'FP',
    'TN',
    'Hit',
    'False positive',
    'False alarm ratio',
  ],
  p.thresholds.map((x) => [
    Math.round(x.limit / 0.0254) + ' in',
    both(x.observed, x.modeled),
    d(x.mae, 1),
    x.tp,
    x.fn,
    x.fp,
    x.tn,
    pct(x.hit),
    pct(x.falsePositive),
    pct(x.falseAlarm),
  ]),
)}`
}
export function validationReport() {
  const v = json<Study>('results/validation.json')
  const search = json<{
    byLevel: { level: string; heldOut: Metrics }[]
    grid: { candidate: Candidate; losses: Record<string, number> }[]
    diagnostics: { held: Group }
  }>('results/search.json')
  const equal = v.folds.filter((f) => name(v.shipped) === name(f.candidate)).length
  const boundary = v.shipped.capacity === Math.max(...search.grid.map((g) => g.candidate.capacity))
  const held = v.held.pooled,
    fit = v.calibration.pooled
  const drivers = v.folds.map((f) => [
    f.heldOut,
    f.gauge ?? '—',
    ...f.withheld.ensemble.map((x) => d(x.mm)),
  ])
  const sensitivity = v.folds.flatMap((f) =>
    v.sensors.map((_, k) => [
      f.heldOut,
      k + 1,
      d(useful(v.held, f.heldOut, k)?.measured ?? null, 3),
      ...f.withheld.ensemble.map((x) => d(x.peak[k], 3)),
    ]),
  )
  return `# Validation | Hollis, Queens

Generated from [recorded experiments](../results/validation-inputs.json), [search scores](../results/search.json) and [final comparisons](../results/validation.json). Run \`npm run validate\` for the full experiment, or \`npm run report\` to rebuild these tables from committed results.

The [separate Python check](../data-pipeline/check_validation.py) recalculates the training losses, selected settings, withheld metrics, calibration and small checks directly from the archived profiles. It checks the scoring without rerunning the hydraulic model.

**Held-out street peaks**

${fraction(held.depthHits, held.count)} of street peaks fall within ±30%. ${fraction(held.timeHits, held.count)} peak times fall within ±15 minutes. ${held.depthPass ? 'The pooled depth target was met.' : 'The depth target of at least 60% was missed.'} ${held.timePass ? 'All available peaks met the timing target.' : 'The timing target was missed on some pairs.'} ${held.depthPass && held.timePass ? 'This is a site-specific test on a small archive.' : 'These results do not support reliable street-level prediction.'}

${table(summaryHead, [scoreRow('Held out', held), scoreRow('Calibration', fit)])}

The published replay uses **${name(v.shipped)}**, selected on all four events. Its measured performance is **calibration**. In each held-out fold, the excluded event supplied no fitting loss. The omitted-storm setting matched the all-storm setting in ${equal} of ${v.folds.length} folds. ${equal === v.folds.length ? 'That is why both rows are identical. The selections are separate, but they reuse the same model runs.' : ''} The four events are from one neighborhood and do not establish geographic transfer.

## Experiment

See the [frozen protocol](PROTOCOL.md) and [source definitions](DATA_SOURCES.md). We searched ${v.settings} settings on a ${v.searchDx} m mesh, then simulated the required finalists at ${v.dx} m in Float64. ${v.cases} distinct combinations of mesh, storm, forcing and setting include the small checks and forcing sensitivity. Maximum relative water residual was ${sci(v.maximumClosure)}. The L1 pools are topographic approximations. Settings read as level, connected-area capacity in mm/h and, for inlet capture, fraction blocked.

${table(
  ['Excluded', 'Training events', 'Selected', 'Training loss', 'Test peak MAE m', 'Test NSE'],
  v.folds.map((f) => [
    f.heldOut,
    f.train.join(', '),
    name(f.candidate),
    d(f.loss, 4),
    d(f.withheld.summary.mae, 3),
    efficiencyText(f.withheld.summary.nse, 3),
  ]),
)}

### Why this setting?

The numbers below are dimensionless losses on the ${v.searchDx} m search grid. Each column carries equal weight when that storm is in the training set. Lower is better. ${boundary ? 'The effective drainage rate sits at the top of the declared grid. The study cannot identify a precise hydraulic limit.' : ''} Obstruction here scales a nominal opening. A selected value does not measure how many drains were blocked in Hollis.

${table(
  ['Setting', ...v.folds.map((f) => f.heldOut), 'All-event mean'],
  search.grid.map((r) => [
    name(r.candidate),
    ...v.folds.map((f) => d(r.losses[f.heldOut], 4)),
    d(Object.values(r.losses).reduce((s, v) => s + v, 0) / v.folds.length, 4),
  ]),
)}

### Drainage-level diagnostics at ${v.searchDx} m

${table(
  summaryHead,
  search.byLevel.map((r) => scoreRow(r.level, r.heldOut)),
)}

${search.byLevel.some((r) => r.heldOut.depthPass && r.heldOut.timePass) ? 'The simplest level passing both targets on the screening mesh is ' + search.byLevel.find((r) => r.heldOut.depthPass && r.heldOut.timePass)!.level + '.' : 'Neither level met both targets on the screening mesh.'} A uniform drain or a one-way inlet cannot reproduce sewer water returning under pressure. A spatially uniform radar estimate, coarse routing, inlet placement and the elevation reference can each change the peak. Neither a negative nor a positive NSE identifies which mechanism caused the discrepancy.

### Effect of refining the mesh

${table(summaryHead, [scoreRow(v.searchDx + ' m screening mesh', search.diagnostics.held.pooled), scoreRow(v.dx + ' m final mesh', held)])}

Both rows evaluate the settings selected on the screening mesh against the same observations. Street minima, roof coverage and the dilution of local intake change with resolution. Use the second row for reported skill. This pair of meshes cannot establish numerical convergence.

## Event windows

Recorded storms use the UTC start date as the identifier in results, tables and downloaded file names. The replay shows the New York start date. An evening in Queens can fall on the following UTC day. Each local endpoint includes its own offset. Elapsed minutes begin at the start of the window.

${table(
  ['UTC key', 'Use', 'New York start', 'New York end', 'Minutes'],
  localSite().storms.map((s) => {
    const w = eventWindow(s)!
    return [s.id, s.kind === 'check' ? 'Control' : 'Main', w.from, w.to, s.rain.length]
  }),
)}

## Street measurements

![All withheld hydrographs across the four FloodNet sites](media/validation.svg)

${v.sensors.map((n, i) => i + 1 + '. ' + n).join('\n')}

The November Liberty Avenue profile is absent. It is excluded from all denominators. Model peaks and durations use one-minute output over the full event. NSE uses only paired observed instants. Pooled NSE compares the sum of squared prediction errors to the variation of all observed depths around one common mean. It can look good because storms have different typical depths. The additional within-profile efficiency is one minus the same error sum divided by the sum of squared deviations from each profile’s own mean. This comparison is descriptive. The means require the observed floods and never enter model selection. Positive errors mean overprediction. TP, FP, FN and TN are the threshold classifications. Hit uses observed positives, false-positive rate uses observed negatives and false alarm ratio uses predicted positives. Rates with no denominator remain undefined.

${peakComparison(v)}

${group('Held out across storms', v.held, v.sensors)}

${group('Calibration on all main storms', v.calibration, v.sensors)}

${group('Small events excluded from fitting', v.checks, v.sensors)}

## How much does rainfall change the result?

Totals in mm. Airport observations are independent point measurements and may miss a localized cloudburst. The gauge is used as an alternative input only.

${table(['Storm', 'Airport', 'Site radar', 'Radar × 0.8', 'Radar × 1.2', 'Airport gauge'], drivers)}

Peak depths in metres using each held-out setting at ${v.searchDx} m. All columns use the same mesh. Differences include spatial sampling and storm timing. This envelope is a sensitivity check without a confidence interpretation.

${table(['Storm', 'Sensor', 'Observed', 'Radar', 'Radar × 0.8', 'Radar × 1.2', 'Gauge'], sensitivity)}

${gateReport()}

The result is for screening. See [limitations](LIMITATIONS.md) before using any exposure count.
`
}
export function writeValidationReport() {
  writeTraceReport()
  if (existsSync('results/recession.json')) writeExtension()
  const study = json<Study>('results/validation.json')
  writeFileSync('results/peak-check.json', JSON.stringify(peakCheck(study.held.pairs), null, 2) + '\n')
  writeFileSync('docs/media/validation.svg', profileFigure(study, localSite().storms))
  writeFileSync('docs/VALIDATION.md', validationReport())
  if (existsSync('results/placements.json'))
    writeDesignReport(existsSync('results/suite.json') ? json<Suite>('results/suite.json') : undefined)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeValidationReport()
