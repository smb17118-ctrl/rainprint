import { mainIds } from './protocol.ts'
import { sum } from './statistics.ts'
import type { Pair } from './validation.ts'

type Peak = Pick<Pair, 'storm' | 'sensor' | 'measured' | 'model'>

// Descriptive check only. Read the withheld predictions after selection.
// A storm never contributes its own measurement to the comparator.
export function peakCheck(pairs: readonly Peak[]) {
  const keys = new Set<string>()
  for (const p of pairs) {
    const key = p.storm + '/' + p.sensor
    if (
      !mainIds.includes(p.storm) ||
      keys.has(key) ||
      !Number.isInteger(p.sensor) ||
      p.sensor < 0 ||
      !Number.isFinite(p.measured) ||
      !(p.measured > 0) ||
      !Number.isFinite(p.model) ||
      p.model < 0
    )
      throw new Error('Invalid peak comparison record ' + key)
    keys.add(key)
  }
  if (!pairs.length) throw new Error('No peak measurements')
  const rows = pairs.map(({ storm, sensor, measured, model }) => {
    const training = pairs
      .filter((p) => p.sensor === sensor && p.storm !== storm)
      .map(({ storm, measured }) => ({ storm, measured }))
      .sort((a, b) => a.measured - b.measured)
    if (!training.length) throw new Error('No independent peak for sensor ' + sensor)
    const half = Math.floor(training.length / 2)
    const median =
      training.length % 2
        ? training[half].measured
        : (training[half - 1].measured + training[half].measured) / 2
    return {
      storm,
      sensor,
      measured,
      model,
      median,
      training,
      modelError: model - measured,
      medianError: median - measured,
    }
  })
  const score = (sample: typeof rows) => {
    const mean = (get: (row: (typeof rows)[number]) => number) => sum(sample.map(get)) / sample.length
    return {
      count: sample.length,
      modelMae: mean((r) => Math.abs(r.modelError)),
      medianMae: mean((r) => Math.abs(r.medianError)),
      bias: mean((r) => r.modelError),
      below: sample.filter((r) => r.modelError < 0).length,
      closer: sample.filter((r) => Math.abs(r.modelError) < Math.abs(r.medianError)).length,
      ties: sample.filter((r) => Math.abs(r.modelError) === Math.abs(r.medianError)).length,
    }
  }
  const sensors = [...new Set(rows.map((r) => r.sensor))].sort((a, b) => a - b)
  return {
    units: 'm',
    pooled: score(rows),
    sensors: sensors.map((sensor) => ({ sensor, ...score(rows.filter((r) => r.sensor === sensor)) })),
    rows,
  }
}
