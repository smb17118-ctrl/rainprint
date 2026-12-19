/** Compose approved baseline and plan replays. Compute-only and pack-only
 * passes separate long-running solver jobs from the small release assets. */
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { readPlans, bundle } from './optimize.ts'
import { folder, localSite } from './local-site.ts'
import { publishReference, packFrames } from './reference.ts'
import { shipped } from './tag-experiment.ts'
import { trial, batch, ready, runPath, events, type Experiment } from './batch.ts'
import { saveJSON } from './fit.ts'
import { withImpacts } from './impact.ts'
import { checksum } from './weight-fields.ts'
import { featured } from '../src/data.ts'
import { controlIds, mainIds } from '../src/model/protocol.ts'
import { designStorms } from '../src/model/hydrology.ts'
import { physicalEdits, inventory, validatePlan } from '../src/model/practices.ts'
import { readFrames, type Frames } from '../src/model/frames.ts'
import { keys, type Key } from '../src/model/portfolios.ts'
import type { Minute } from '../src/model/simulate.ts'
import { exposureWindow } from '../src/model/window-exposure.ts'
import type { Suite, ScenarioMetrics } from '../src/model/summary.ts'

export type Name = Key | 'base'
export const ids = [
  featured,
  ...designStorms().map((s) => s.id),
  ...mainIds.filter((i) => i !== featured),
  ...controlIds,
]
export type Entry = { name: Name; job: Experiment }
export function experiments(only: Name[], storms = ids): Entry[] {
  const { grid, footprints } = localSite()
  const c = shipped()
  const inv = inventory(grid, footprints)
  const data = only.some((k) => k !== 'base') ? readPlans() : null
  const edits = new Map<Key, ReturnType<typeof physicalEdits>>()
  if (data)
    for (const o of data.options) {
      validatePlan(inv, o.plan)
      edits.set(o.id, physicalEdits(grid, o.plan))
    }
  const result: Entry[] = []
  for (const id of storms)
    for (const name of only) {
      if (!events.some((s) => s.id === id)) throw new Error('Unknown storm ' + id)
      const changes = name === 'base' ? undefined : edits.get(name)
      if (name !== 'base' && !changes) throw new Error('Missing intervention plan ' + name)
      result.push({ name, job: trial(id, 1, c, 'radar', changes) })
    }
  return result
}

const file = (id: string, n: Name) => folder + n + '-' + id
function sequence(job: Experiment, peak: number, stride: number) {
  const data = readFileSync(runPath(job) + 'frames.gz')
  if (stride === 1) return data
  const f = readFrames(data)
  const n = f.nx * f.ny
  const used = new Map<number, Uint8Array>()
  f.time.forEach((m, i) => {
    if (i % stride === 0 || m === peak || i === f.length - 1)
      used.set(m, f.values.subarray(i * n, (i + 1) * n))
  })
  return packFrames(f.nx, f.ny, used)
}

function store({ name, job }: Entry, stride: number, base?: Frames, reference?: Minute[]) {
  const run = withImpacts(job)
  const raw = sequence(job, run.peakMinute, stride)
  const { storm, dx, kpi, impact, series, peakMinute, steps, floodMinute, budget } = run
  assert.equal(dx, 4)
  const deepest = run.deepest.map((_, i) => Math.max(...series.map((s) => s.sensor[i])))
  publishReference({ ...run, deepest }, raw, name, base)
  const prefix = file(storm, name)
  const result = readFileSync(prefix + '.json')
  const encoded = readFileSync(prefix + '.gz')
  const original = readFrames(raw)
  const frame = readFrames(encoded, base)
  assert.deepEqual(frame.time, original.time)
  assert(
    Buffer.from(frame.values.buffer, frame.values.byteOffset, frame.values.length).equals(
      original.values,
    ),
    'Changed plan replay',
  )
  assert(frame.time.includes(peakMinute))
  if (name !== 'base' && !reference) throw Error('Missing baseline exposure series')
  const item: ScenarioMetrics = {
    window: exposureWindow(reference ?? series, series),
    storm,
    plan: name,
    dx,
    kpi,
    impact,
    peakMinute,
    steps,
    floodMinute,
    budget,
    deepest,
    dataHash: checksum(result),
    mapHash: checksum(encoded),
    size: result.length + encoded.length,
    frames: frame.length,
  }
  console.log(name, storm, item.frames, 'frames', item.size, 'bytes', Math.round(kpi.harmful), 'm3')
  return { item, frame, series }
}

export function pack(complete = true, stride = 1) {
  const hasPlans = existsSync(bundle)
  const list = experiments(hasPlans ? ['base', ...keys] : ['base'])
  const models: ScenarioMetrics[] = []
  const stormIds: string[] = []
  for (const id of ids) {
    let base: Frames | undefined
    let reference: Minute[] | undefined
    for (const e of list.filter((entry) => entry.job.storm === id)) {
      if (!ready(e.job)) {
        if (complete) throw new Error('Missing ' + id + ' ' + e.name)
        if (!base) break
        continue
      }
      const { item, frame, series } = store(e, stride, base, reference)
      if (!base) {
        reference = series
        base = frame
        stormIds.push(id)
      }
      models.push(item)
    }
  }
  const suite: Suite = {
    stormIds,
    models,
    complete: hasPlans && models.length === ids.length * (keys.length + 1),
  }
  const bytes = readdirSync(folder).reduce((n, k) => n + statSync(folder + k).size, 0)
  console.log('Scenario A', bytes, 'bytes,', models.length, 'replays')
  if (!stormIds.includes(featured)) throw new Error('Missing May replay')
  if (bytes > 30000000) throw new Error('Scenario exceeds 30 MB. Repack with lower temporal density.')
  saveJSON('results/suite.json', suite)
  return suite
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const param = (key: string) => args.find((a) => a.startsWith('--' + key + '='))?.split('=')[1]
  const only = param('plans')?.split(',') as Name[] | undefined
  const selected: Name[] =
    only ?? (existsSync(bundle) ? ['base', 'showcase', 'grey', 'starter'] : ['base'])
  const storms = param('storms')?.split(',') ?? ids
  if (!args.includes('--pack')) {
    const jobs = experiments(selected, storms)
    await batch(
      jobs.map((e) => e.job),
      'Reference suite',
    )
  }
  if (!args.includes('--compute')) pack(!args.includes('--partial'), Number(param('stride') ?? 1))
}
