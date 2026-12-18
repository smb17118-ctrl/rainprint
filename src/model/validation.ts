import { thresholds, INCH, type Candidate } from './hydrology.ts'
import type { Profile, Storm } from './site.ts'
import { nse, sum } from './statistics.ts'
import { mainIds, candidateKey, tolerances } from './protocol.ts'
import P from './parameters.json' with { type: 'json' }

export type Trace = number[][]
export type Prediction = { storm: string; candidate: Candidate; dx: number; depth: Trace }
export function prediction(run: {
  storm: string
  candidate: Candidate
  dx: number
  series: { sensor: number[] }[]
}): Prediction {
  return {
    storm: run.storm,
    candidate: run.candidate,
    dx: run.dx,
    depth: run.series[0].sensor.map((_, k) => run.series.map((s) => s.sensor[k])),
  }
}
const mean = (a: number[]) => (a.length ? sum(a) / a.length : 0)
const absolute = (a: number[]) => mean(a.map(Math.abs))
const ratio = (a: number, b: number) => (b === 0 ? null : a / b)
const present = (a: (number | null)[]) => a.filter((v): v is number => v !== null)
export const sample = (values: number[], minute: number) => {
  if (minute < 0 || minute > values.length - 1) throw new Error('Observation outside model window')
  const lo = Math.floor(minute),
    hi = Math.ceil(minute)
  return values[lo] + (minute - lo) * (values[hi] - values[lo])
}
export function duration(h: number[], limit: number) {
  let minutes = 0
  for (let i = 1; i < h.length; i++) {
    const a = h[i - 1],
      b = h[i]
    if (a >= limit && b >= limit) minutes++
    else if (a >= limit || b >= limit) minutes += (Math.max(a, b) - limit) / Math.abs(b - a)
  }
  return minutes
}

export function sensorScore(h: number[], o: Profile) {
  if (!h.length || h.some((v) => v < 0 || !Number.isFinite(v))) throw new Error('Invalid model profile')
  if (!o.depthIn.length || o.seconds.length !== o.depthIn.length || o.peakIn <= 0)
    throw new Error('Invalid QC profile')
  const obs = o.depthIn.map((d) => d * INCH)
  const predicted = o.seconds.map((t) => sample(h, t / 60))
  const errors = obs.map((v, i) => predicted[i] - v)
  const sse = sum(errors.map((x) => x * x))
  const rmse = Math.sqrt(sse / errors.length)
  const measured = o.peakIn * INCH,
    model = Math.max(...h)
  const when = model > 0 ? h.indexOf(model) : null
  const t = o.peakSec / 60
  const timing = when === null ? null : when - t
  const difference = model - measured
  const relative = difference / measured
  const durations = thresholds.map((d, i) => {
    const observed = o.durationMin[i]
    const modeled = duration(h, d)
    return {
      observed,
      modeled,
      difference: modeled - observed,
      seen: measured >= d,
      forecast: model >= d,
    }
  })
  const w = P.search.weights.value
  const scale = Math.max(measured, thresholds[0])
  const loss =
    (w[0] * Math.abs(difference)) / scale +
    (w[1] * rmse) / scale +
    w[2] * (timing === null ? 1 : Math.abs(timing) / 60) +
    (w[3] * absolute(durations.map((d) => d.difference))) / 60
  return {
    measured,
    model,
    difference,
    relative,
    observedMinute: t,
    modelMinute: when,
    timing,
    rmse,
    samples: obs.length,
    obsSum: sum(obs),
    obsSquare: sum(obs.map((v) => v * v)),
    sse,
    nse: nse(obs, predicted),
    durations,
    loss,
    depthTarget: Math.abs(relative) <= tolerances.relativePeak,
    timeTarget: timing !== null && Math.abs(timing) <= tolerances.timingMinutes,
  }
}
export type Pair = ReturnType<typeof sensorScore> & {
  sensor: number
  storm: string
  setting: string
  dx: number
}
export function pairs(storm: Storm, prediction: Prediction): Pair[] {
  if (
    prediction.storm !== storm.id ||
    prediction.depth.length !== storm.observations.length ||
    prediction.depth.some((h) => h.length !== storm.rain.length + 1)
  )
    throw new Error('Mismatched series')
  const rows: Pair[] = []
  storm.observations.forEach((o, k) => {
    if (o)
      rows.push({
        ...sensorScore(prediction.depth[k], o),
        sensor: k,
        storm: storm.id,
        setting: candidateKey(prediction.candidate),
        dx: prediction.dx,
      })
  })
  return rows
}
export function contingency(pairs: Pair[], j: number) {
  let tp = 0,
    fn = 0,
    fp = 0,
    tn = 0
  for (const p of pairs) {
    const { forecast, seen } = p.durations[j]
    if (seen) {
      if (forecast) tp++
      else fn++
    } else if (forecast) fp++
    else tn++
  }
  return {
    tp,
    fn,
    fp,
    tn,
    hit: ratio(tp, tp + fn),
    falsePositive: ratio(fp, fp + tn),
    falseAlarm: ratio(fp, fp + tp),
  }
}
export function pool(rows: Pair[]) {
  if (!rows.length) throw new Error('Empty score pool')
  const count = rows.length
  const samples = sum(rows.map((r) => r.samples))
  const sse = sum(rows.map((r) => r.sse))
  const denominator = sum(rows.map((r) => r.obsSquare)) - sum(rows.map((r) => r.obsSum)) ** 2 / samples
  const depthHits = rows.filter((r) => r.depthTarget).length
  const timeHits = rows.filter((r) => r.timeTarget).length
  const timing = present(rows.map((r) => r.timing))
  return {
    count,
    samples,
    meanObserved: mean(rows.map((r) => r.measured)),
    meanPredicted: mean(rows.map((r) => r.model)),
    bias: mean(rows.map((r) => r.difference)),
    mae: absolute(rows.map((r) => r.difference)),
    signedRelative: mean(rows.map((r) => r.relative)),
    mape: absolute(rows.map((r) => r.relative)),
    timingCount: timing.length,
    meanTiming: timing.length ? mean(timing) : null,
    timeMae: timing.length ? absolute(timing) : null,
    rmse: Math.sqrt(sse / samples),
    nse: denominator <= 1e-14 ? null : 1 - sse / denominator,
    loss: mean(rows.map((r) => r.loss)),
    depthHits,
    timeHits,
    depthFraction: depthHits / count,
    timeFraction: timeHits / count,
    depthPass: depthHits / count >= tolerances.share,
    timePass: timeHits === count,
    thresholds: thresholds.map((limit, i) => ({
      limit,
      observed: mean(rows.map((r) => r.durations[i].observed)),
      modeled: mean(rows.map((r) => r.durations[i].modeled)),
      mae: absolute(rows.map((r) => r.durations[i].difference)),
      ...contingency(rows, i),
    })),
  }
}
export function summarize(rows: Pair[]) {
  const unique = [...new Set(rows.map((r) => r.sensor))].sort((a, b) => a - b)
  return {
    pooled: pool(rows),
    sensors: unique.map((sensor) => ({ sensor, ...pool(rows.filter((r) => r.sensor === sensor)) })),
    pairs: rows,
  }
}
export type SearchResult = { candidate: Candidate; losses: Record<string, number> }
export function select(results: SearchResult[], heldOut: string | null) {
  if (!results.length) throw new Error('No model candidates')
  const train = mainIds.filter((id) => id !== heldOut)
  if (heldOut !== null && train.length !== 3) throw new Error('Invalid fold')
  const scores = results.map((r) => mean(train.map((id) => r.losses[id])))
  if (scores.some((v) => !Number.isFinite(v))) throw new Error('Missing training scores')
  const loss = Math.min(...scores)
  const index = scores.indexOf(loss)
  return { heldOut, train, candidate: results[index].candidate, loss }
}
export function folds(results: SearchResult[]) {
  return {
    calibration: select(results, null),
    folds: mainIds.map((storm) => ({ ...select(results, storm), heldOut: storm })),
  }
}
