import { mkdirSync, writeFileSync } from 'node:fs'
import { candidateKey, mainIds, candidates, searchFactor } from '../src/model/protocol.ts'
import { pairs, pool, prediction, folds, summarize } from '../src/model/validation.ts'
import { events, readExperiment, trial } from './batch.ts'
import { search } from './search.ts'
import type { Candidate } from '../src/model/hydrology.ts'
export const saveJSON = (path: string, data: unknown, pretty = true) =>
  writeFileSync(
    path,
    JSON.stringify(
      data,
      (_, v) => {
        if (typeof v === 'number' && !Number.isFinite(v))
          throw new Error('Cannot publish nonfinite statistic')
        return v
      },
      pretty ? 2 : undefined,
    ) + '\n',
  )
export const observed = (id: string) => events.find((s) => s.id === id)!
export const evaluate = (id: string, c: Candidate, factor: number) =>
  pairs(observed(id), prediction(readExperiment(trial(id, factor, c))))
export async function fit() {
  await search()
  const grid = candidates.map((candidate) => {
    const byStorm = mainIds.map((id) => ({ id, ...pool(evaluate(id, candidate, searchFactor)) }))
    return { candidate, losses: Object.fromEntries(byStorm.map((r) => [r.id, r.loss])), byStorm }
  })
  const choice = folds(grid)
  const byLevel = ['L0', 'L1'].map((level) => {
    const { folds: held, calibration } = folds(grid.filter((r) => r.candidate.level === level))
    return {
      level,
      calibration,
      folds: held,
      heldOut: pool(held.flatMap((f) => evaluate(f.heldOut, f.candidate, searchFactor))),
    }
  })
  const train = mainIds.flatMap((s) => evaluate(s, choice.calibration.candidate, searchFactor))
  const test = choice.folds.flatMap((r) => evaluate(r.heldOut, r.candidate, searchFactor))
  const result = {
    ...choice,
    byLevel,
    diagnostics: { training: summarize(train), held: summarize(test) },
    grid,
  }
  mkdirSync('results', { recursive: true })
  saveJSON('results/search.json', result)
  console.log(
    'Calibration',
    candidateKey(choice.calibration.candidate),
    'Held out',
    choice.folds.map((s) => [s.heldOut, candidateKey(s.candidate)]),
  )
  return choice
}
