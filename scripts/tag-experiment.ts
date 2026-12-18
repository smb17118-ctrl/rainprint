import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { Particles, stormTags } from '../src/model/particles.ts'
import { sum } from '../src/model/statistics.ts'
import { thresholds, type Candidate } from '../src/model/hydrology.ts'
import type { Hooks, Run } from '../src/model/simulate.ts'
import { selectedBatches, localOrder } from '../src/model/sampling.ts'
import { mainIds } from '../src/model/protocol.ts'
import { trial, events, execute, ready, readExperiment, key, type Experiment } from './batch.ts'
import { json } from './local-site.ts'
import { record } from './reference.ts'

export type TraceRecord = {
  scenario: Experiment
  tagWeight: number
  batches: number
  tags: number
  peak: number
  minutes: number
  run: Run
}
export const tagRoot = (j: Experiment, batches = selectedBatches(j.factor)) =>
  '.cache/traces/' + key(j) + '-' + batches + '/'
export const traceStamp = (minute: number) => minute + '.zst'
export function readPlane(root: string, file: string) {
  const d = zstdDecompressSync(readFileSync(root + file))
  return d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)
}
export function readPositions(root: string, minute: number) {
  return new Int32Array(readPlane(root, traceStamp(minute)))
}
export const shipped = () =>
  json<{ calibration: { candidate: Candidate } }>('results/search.json').calibration.candidate
export function runTags(j: Experiment, batches = selectedBatches(j.factor)) {
  const weather = events.find((s) => s.id === j.storm)!
  if (!weather || j.forcing !== 'radar' || j.edits) throw new Error('Trace a baseline storm')
  const dir = tagRoot(j, batches)
  const stamp = dir + 'index.json'
  if (existsSync(stamp)) {
    const saved = json<TraceRecord>(stamp)
    if (saved.scenario.storm !== j.storm || saved.batches !== batches) throw new Error('Stale trace')
    return saved
  }
  mkdirSync(dir, { recursive: true })
  const save = (file: string, bytes: Uint8Array) =>
    writeFileSync(
      dir + file,
      zstdCompressSync(bytes, { params: { [constants.ZSTD_c_compressionLevel]: 1 } }),
    )
  let tags: Particles
  let supply: (v: number) => void
  let sort: () => void
  let max = -1
  const hooks: Hooks = {
    setup({ flow, losses, storm }) {
      const track = stormTags(flow.size, flow.dx, batches, sum(storm.rain))
      tags = track.tags
      supply = track.supply
      sort = localOrder(tags)
      flow.observer = losses.observer = tags
    },
    before({ flow }, dt, rate) {
      supply(dt * rate)
      if (flow.steps % 64 === 0) sort()
    },
    minute({ flow, idx }, m, metrics) {
      save(traceStamp(m), new Uint8Array(tags.positions.buffer))
      if (metrics.harmful > max) {
        max = metrics.harmful
        const mask = new Uint8Array(flow.size)
        for (let c = 0; c < mask.length; c++)
          if (idx.perimeter[c] && flow.h[c] >= thresholds[1]) mask[c] = 1
        save('harmful.zst', mask)
        save('peak.zst', new Uint8Array(flow.h.buffer))
      }
      if (m % 10 === 0) console.log('tags', m, tags.count, 'live', tags.released, 'released')
    },
  }
  let run: Run
  if (weather.kind === 'design' && !ready(j)) {
    execute(j, hooks)
    run = readExperiment(j)
  } else {
    run = record(j.storm, j.factor, j.candidate, [], 'traced-' + key(j), hooks).run
  }
  if (tags!.released !== tags!.positions.length) throw new Error('Incomplete releases')
  const meta: TraceRecord = {
    scenario: j,
    tagWeight: tags!.volume,
    batches,
    tags: tags!.released,
    peak: run.peakMinute,
    minutes: weather.rain.length,
    run,
  }
  writeFileSync(stamp, JSON.stringify(meta))
  return meta
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const factor = Number(process.env.RAINPRINT_FACTOR ?? 1)
  const c = shipped()
  for (const id of process.argv.length > 2
    ? process.argv.slice(2)
    : [...mainIds, ...events.filter((s) => s.kind === 'design').map((s) => s.id)]) {
    const j = trial(id, factor, c)
    console.log('Tracking', key(j))
    const meta = runTags(j)
    console.log('Recorded', meta.tags, 'rain tags at', meta.run.dx, 'm. Peak minute', meta.peak)
  }
}
