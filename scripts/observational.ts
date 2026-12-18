import type { Candidate } from '../src/model/hydrology.ts'
import { mainIds, controlIds, candidateKey, candidates, searchFactor } from '../src/model/protocol.ts'
import { pairs, prediction, pool, summarize, folds, type Prediction } from '../src/model/validation.ts'
import { force, readExperiment, trial, type Forcing, type Experiment, key } from './batch.ts'
import { observed } from './fit.ts'
import { variants, finalCases } from './finalists.ts'
import { localSite } from './local-site.ts'
import { catchments } from '../src/model/drainage.ts'
import type { Run } from '../src/model/simulate.ts'

type Entry = {
  name: string
  forcing: Forcing
  mm: number
  budget: Run['budget']
  steps: number
  values: Prediction
}
export const getEntry = (j: Experiment): Entry => {
  const r = readExperiment(j)
  return {
    name: key(j),
    forcing: j.forcing,
    mm: force(observed(j.storm), j.forcing).mm,
    budget: r.budget,
    steps: r.steps,
    values: prediction(r),
  }
}
export function database(picks: ReturnType<typeof folds>) {
  const selection = candidates.flatMap((c) => mainIds.map((id) => trial(id, searchFactor, c)))
  const { calibration, withheld, checks, sensitivity } = finalCases(picks)
  const jobs = [
    ...new Map(
      [...selection, ...calibration, ...withheld, ...checks, ...sensitivity].map((j) => [key(j), j]),
    ).values(),
  ]
  return jobs.map(getEntry)
}
export function assess(data: Entry[]) {
  const db = new Map(data.map((entry) => [entry.name, entry]))
  if (db.size !== data.length) throw new Error('Duplicate cases in validation')
  const get = (id: string, c: Candidate, factor: number, variant: Forcing = 'radar') => {
    const job = trial(id, factor, c, variant)
    const row = db.get(key(job))
    if (
      !row ||
      row.values.storm !== id ||
      candidateKey(row.values.candidate) !== candidateKey(c) ||
      row.forcing !== variant ||
      row.values.dx !== factor * 4
    )
      throw new Error('Wrong validation record ' + key(job))
    const { rain, soil, storedBelow, sewer, outflow, surface, relative, clip } = row.budget
    const mm = force(observed(id), variant).mm
    if (
      Math.abs(mm - row.mm) > 1e-6 ||
      Math.abs(1 - (soil + storedBelow + sewer + outflow + surface) / rain) > 1e-9 ||
      relative >= 1e-9 ||
      clip !== 0
    )
      throw new Error('Volume inconsistency ' + key(job))
    return row
  }
  const scores = (id: string, c: Candidate, factor = 1) =>
    pairs(observed(id), get(id, c, factor).values)
  const results = candidates.map((candidate) => ({
    candidate,
    losses: Object.fromEntries(
      mainIds.map((id) => [id, pool(scores(id, candidate, searchFactor)).loss]),
    ),
  }))
  const selected = folds(results)
  const shipped = selected.calibration.candidate
  const foldReports = selected.folds.map((f) => {
    const id = f.heldOut
    const rows = scores(id, f.candidate)
    const control = scores(id, shipped)
    const forecast = get(id, f.candidate, 1)
    const base = get(id, shipped, 1)
    const forcing = (c: Candidate) =>
      variants.map((variant) => {
        const result = get(id, c, searchFactor, variant)
        return {
          variant,
          mm: result.mm,
          peak: result.values.depth.map((h) => Math.max(...h)),
          depth: result.values.depth,
        }
      })
    const obs = observed(id)
    return {
      ...f,
      gauge: obs.gaugeStation,
      gauges: obs.gauges,
      radarMm: obs.mm,
      withheld: {
        summary: pool(rows),
        depth: forecast.values.depth,
        budget: forecast.budget,
        ensemble: forcing(f.candidate),
      },
      calibrated: {
        summary: pool(control),
        depth: base.values.depth,
        budget: base.budget,
        ensemble: forcing(shipped),
      },
    }
  })
  const held = summarize(selected.folds.flatMap((f) => scores(f.heldOut, f.candidate)))
  const calibration = summarize(mainIds.flatMap((id) => scores(id, shipped)))
  const checks = summarize(controlIds.flatMap((id) => scores(id, shipped)))
  const { grid } = localSite()
  const basins = catchments(grid)
  const sensorPools = grid.site.sensors.map((s) => {
    const i = Math.floor((s.cell % grid.site.nx) / basins.factor)
    const j = Math.floor(s.cell / (grid.site.nx * basins.factor))
    return basins.labels[j * basins.nx + i]
  })
  return {
    study: 'Hollis',
    dx: grid.site.dx,
    searchDx: searchFactor * grid.site.dx,
    settings: candidates.length,
    cases: db.size,
    poolCount: basins.sags.length + 4,
    sensorPools,
    sensors: grid.site.sensors.map((s) => s.name),
    shipped,
    loss: selected.calibration.loss,
    held,
    calibration,
    checks,
    folds: foldReports,
    maximumClosure: Math.max(...data.map((r) => r.budget.relative)),
    budgetsPass: data.every((r) => r.budget.relative < 1e-9 && r.budget.clip === 0),
  }
}
export type Study = ReturnType<typeof assess>
export type Records = Entry[]
