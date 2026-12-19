/** Measured interface settings and a stable bridge from displayed summaries
 * to the computational results. Run while preparing a release, never in app. */
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { json, folder } from './local-site.ts'
import { millionDollars } from '../src/model/price-cases.ts'
import { eventWindow } from '../src/model/event-time.ts'
import { tour } from '../src/view/tour.ts'
import { gates } from '../src/view/shell.ts'
import { changeKey } from '../src/view/depth-change.ts'
import { depthKey, usGallonsPerM3 } from '../src/view/format.ts'
import { candidates, tolerances, mainIds, controlIds } from '../src/model/protocol.ts'
import { INCH, designStorms } from '../src/model/hydrology.ts'
import type { Storm, Site } from '../src/model/site.ts'
import { phaseEffect } from '../src/model/budget-rows.ts'
import type { Suite } from '../src/model/summary.ts'
import type { Study } from './observational.ts'
import P from '../src/model/parameters.json' with { type: 'json' }
import { featured } from '../src/data.ts'

const text = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
function capture(s: string, r: RegExp) {
  const match = r.exec(s)
  if (!match) throw new Error('Missing evidence ' + r.source)
  return match[0]
}

export function interfaceRecord() {
  const site = json<Site>(folder + 'site.json')
  const observed = json<Storm[]>(folder + 'storms.json')
  const cases = [...observed, ...designStorms()]
  const measured = observed.find((s) => s.id === featured)!
  const domain = json<{ nx: number; ny: number; dx: number; crs: string }>('results/domain.json')
  const tests = json<{ storm: string; dx: number }>('results/gpu.json')
  const experiment = json<{ dx: number }>('results/optimizer.json')
  const rainfall = P.search.forcing.value
  assert.equal(domain.nx, site.nx)
  assert.equal(domain.ny, site.ny)
  assert.equal(tests.dx, domain.dx * P.search.factor.value)
  assert.equal(experiment.dx, domain.dx * P.optimization.factor.value)
  const sheets = Array.from(
    text('src/view/report.ts').matchAll(/strip\('([^']+)', ref, (\d+),/g),
    (m) => ({ name: m[1], page: +m[2] }),
  )
  assert.deepEqual(
    sheets.map((s) => s.page),
    Array.from(sheets, (_, i) => i + 1),
  )
  assert(sheets.length > 0)
  const planSheet = text('src/view/plan-sheet.ts')
  const amount = json<{
    samples: unknown[]
    result: { beaten: number; ties: number; mean: number; target: number }
    small: { cases: unknown[] }
  }>('results/placements.json')
  const designs = json<{ steps: unknown[]; options: { cost: { capital: number[] } }[] }>(
    'results/optimizer.json',
  )
  const s = json<{ stormCount: number; deepestIn: number }>('results/observations.json')
  assert.equal(measured.observations[0]!.peakIn, s.deepestIn)
  const study = existsSync('results/validation.json') ? json<Study>('results/validation.json') : null
  const suite = existsSync('results/suite.json') ? json<Suite>('results/suite.json') : null
  const projected = domain.crs
  const mayHeld = study?.held.pairs.find((p) => p.storm === featured && p.sensor === 0)
  const sample = suite?.models.find((r) => r.storm === featured && r.plan === 'base')
  const plan = suite?.models.find((r) => r.storm === featured && r.plan === 'showcase')
  const grey = suite?.models.find((r) => r.storm === featured && r.plan === 'grey')
  const small = suite?.models.find((r) => r.storm === featured && r.plan === 'starter')
  const phases = suite && phaseEffect(suite, featured)
  const published =
    sample && plan
      ? {
          initial: sample.kpi.harmful,
          ...(small && phases
            ? {
                starter: small.kpi.harmful,
                starterSensorIn: small.deepest[0] / INCH,
                starterGain: phases.first,
                starterPercent: phases.share == null ? null : 100 * phases.share,
              }
            : {}),
          ...(grey
            ? {
                sewer: grey.kpi.harmful,
                sewerSensorIn: grey.deepest[0] / INCH,
                sewerMinusSurface: grey.kpi.harmful - plan.kpi.harmful,
                surfaceMinusSewerIn: (plan.deepest[0] - grey.deepest[0]) / INCH,
              }
            : {}),
          after: plan.kpi.harmful,
          avoided: sample.kpi.harmful - plan.kpi.harmful,
          percent: 100 * (1 - plan.kpi.harmful / sample.kpi.harmful),
          residential: sample.kpi.residential - plan.kpi.residential,
          belowGrade: sample.kpi.basements - plan.kpi.basements,
          avoidedUSD: sample.impact.damage[1] - plan.impact.damage[1],
          sensorIn: [sample.deepest[0] / INCH, plan.deepest[0] / INCH],
        }
      : null
  return {
    context:
      'Derived by scripts/interface.ts from the indicated sources. Interface settings and labels are part of the design, not field observations.',
    configuration: {
      engine: capture(text('docs/AI_DISCLOSURE.md'), /GPT-\d+/),
      cpuPrecision: capture(text('src/model/flow.ts'), /Float\d+/),
      webgl: capture(text('src/view/map.ts'), /webgl\d+/),
      dataCheck: capture(text('package.json'), /e\de:live/),
      format: capture(text('src/view/report-paper.css'), /A\d/),
      registeredPractices: Object.keys(P.practice).length,

      tourSeconds: tour.at(-1)!.end,
      chapters: tour.length,
      depthKey,
      changeKey,
      usGallonsPerM3,
      thresholdsIn: P.thresholds.value,
      pageCount: sheets.length,
      sheets,
      zero: 0,
      fullScalePercent: 100,
      halfScalePercent: 50,
      initialPlayback: 1,
      sensorNumber: 1,
      mapDimensions: ['2D', '3D'],
      levelNames: [...new Set(candidates.map((c) => c.level))],
      drawNumber: capture(planSheet, /C-\d+/),
      planGrid: capture(planSheet, /NAD\d+ +\/ +UTM ZONE \d+N/),
      projected,
      sensorCount: site.sensors.length,
      sites: site.sensors.map((s) => s.name),
      priceYear: capture(P.impact.cpi.unit, /\d{4}$/),
      inletReference: capture(P.inlet.width.source, /HEC-\d+/),
      terrainReference: capture(text('docs/DATA_SOURCES.md'), /3DEP/),
      hazardReference: capture(P.hazard.thresholds.source, /FD\d+/),
      nodeMajor: Number(
        capture(text('.github/workflows/verify.yml'), /node-version: ['"]?\d+/).match(/\d+/)![0],
      ),
      designBudgets: P.optimization.budgets.value,
      quickSeconds: P.optimization.short.value,
    },
    dates: { featured, primary: site.sensors[0].name, firstSensor: site.sensors[0].id },
    events: cases.map((v) => ({
      id: v.id,
      kind: v.kind,
      utc: v.start,
      window: eventWindow(v),
      duration: v.rain.length,
      mm: v.mm,
      inches: v.mm / (INCH * 1000),
      sensorPeaksIn: v.observations.map((o) => o?.peakIn ?? null),
    })),
    study: {
      sensorEvents: observed
        .filter((v) => mainIds.includes(v.id))
        .flatMap((v) => v.observations.filter(Boolean)).length,
      folds: mainIds.length,
      trainingStorms: mainIds.length - 1,
      candidates: candidates.length,
      controlEvents: controlIds.length,
      designStorms: designStorms().length,
      protocols: [...mainIds, ...controlIds],
      tolerances: {
        depthPct: 100 * tolerances.relativePeak,
        timeMin: tolerances.timingMinutes,
        minimumPct: 100 * tolerances.share,
      },
      forcingPct: rainfall.map((h) => Math.round(100 * (h - 1))),
      ...(mayHeld
        ? { mayHeldIn: mayHeld.model / INCH, mayErrorIn: Math.abs(mayHeld.difference) / INCH }
        : {}),
      depthHits: study?.held.pooled.depthHits ?? null,
      timingHits: study?.held.pooled.timeHits ?? null,
      bySensor: study
        ? Object.fromEntries(
            (['held', 'calibration'] as const).map((mode) => [
              mode,
              study[mode].sensors.map((s) => ({
                street: study.sensors[s.sensor],
                profiles: s.count,
                samples: s.samples,
                inBand: s.depthHits,
                below: study[mode].pairs.filter((p) => p.sensor === s.sensor && p.difference < 0)
                  .length,
                biasM: s.bias,
                maeM: s.mae,
              })),
            ]),
          )
        : null,
    },
    checks: {
      labels: Object.keys(gates),
      count: Object.keys(gates).length,
      passed: Object.values(gates).filter((t) => t.pass).length,
    },
    design: {
      priceUnit: millionDollars,
      rounds: designs.steps.length,
      controls: amount.samples.length,
      moreEffective: amount.samples.length - amount.result.beaten - amount.result.ties,
      smallCases: amount.small.cases.length,
      smallSites: P.optimization.subset.value,
      reductionVsMeanPercent: 100 * (amount.result.target / amount.result.mean - 1),
      plans: designs.options.length,
      publishedRuns: suite?.models.length ?? 0,
      complete: suite?.complete ?? false,
    },
    may: published,
  }
}
