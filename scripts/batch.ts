/** Worker pool for independent full-domain experiments. Each case writes an
 * input signature last, so a stopped partial run will never be reused. */
import { availableParallelism } from 'node:os'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { folder, json } from './local-site.ts'
import { designStorms, type Candidate, type Treatment } from '../src/model/hydrology.ts'
import { sum } from '../src/model/statistics.ts'
import { candidateKey } from '../src/model/protocol.ts'
import type { Run, Hooks } from '../src/model/simulate.ts'
import type { Storm } from '../src/model/site.ts'
import { record } from './reference.ts'
import P from '../src/model/parameters.json' with { type: 'json' }

export type Forcing = 'radar' | 'low' | 'high' | 'gauge'
export type Experiment = {
  storm: string
  factor: number
  candidate: Candidate
  forcing: Forcing
  edits?: Treatment[]
}
export const trial = (
  storm: string,
  factor: number,
  candidate: Candidate,
  forcing: Forcing = 'radar',
  edits?: Treatment[],
): Experiment => ({ storm, factor, candidate, forcing, edits })
export const events = [...json<Storm[]>(folder + 'storms.json'), ...designStorms()]
export function force(s: Storm, variant: Forcing) {
  if (variant === 'radar') return s
  const f = P.search.forcing.value[variant === 'high' ? 2 : 0]
  const rain = variant === 'gauge' ? s.gaugeRain : s.rain.map((mm) => mm * f)
  if (!rain || rain.length !== s.rain.length) throw new Error('Missing rainfall variant')
  return { ...s, rain, mm: sum(rain) }
}
const digest = (obj: unknown) => createHash('sha256').update(JSON.stringify(obj)).digest('hex')
// Increment for any numerical change. Keep shared cases independent of
// display logic, performance logging and downstream metrics.
const signature = digest({
  engine: 'chen-noelle-hll-open-v2-l0-l1',
  grid: ['grid.gz', 'site.json', 'buildings.gz', 'storms.json'].map((p) =>
    createHash('sha256')
      .update(readFileSync(folder + p))
      .digest('hex'),
  ),
  physics: [
    P.cfl,
    P.gravity,
    P.dry,
    P.maxStepPerMetre,
    P.outwardSlope,
    P.hydraulicRoofHeight,
    P.cover,
    P.existing,
    P.inlet,
    P.search,
    P.designStorms,
  ],
})
const stepLength = json<{ dx: number }>(folder + 'site.json').dx
export const identifier = (job: Experiment) =>
  'exp-' +
  candidateKey(job.candidate) +
  '-' +
  job.forcing +
  (job.edits ? '-' + digest(job.edits).slice(0, 16) : '')
export const key = (job: Experiment) =>
  identifier(job) + '-' + job.storm + '-' + job.factor * stepLength
const root = '.cache/runs/'
export const runPath = (job: Experiment) => root + key(job) + '/'
export function readExperiment(job: Experiment): Run {
  if (!ready(job)) throw new Error('Case is incomplete ' + key(job))
  return json<Run>(runPath(job) + 'run.json')
}
const hash = (job: Experiment) => digest([signature, job])
export function ready(job: Experiment) {
  const dir = runPath(job)
  const file = dir + 'complete'
  return (
    existsSync(file) &&
    readFileSync(file, 'utf8') === hash(job) &&
    ['run.json', 'frames.gz', 'peak.bin'].every((f) => existsSync(dir + f))
  )
}
export function execute(job: Experiment, hooks: Hooks = {}) {
  if (ready(job)) return
  const original = events.find((s) => s.id === job.storm)!
  if (!original) throw new Error('Unknown storm')
  const forced = force(original, job.forcing)
  const { run } = record(
    job.storm,
    job.factor,
    job.candidate,
    job.edits,
    identifier(job),
    hooks,
    forced,
  )
  if (!Number.isFinite(run.budget.relative) || run.budget.relative > 1e-9 || run.budget.clip !== 0)
    throw new Error('Batch budget check')
  writeFileSync(runPath(job) + 'complete', hash(job))
}
// Import the May L0 replay only when it is the actual pre-search run on this
// snapshot. Never mistake a future published plan for a calibration result.
export function reuseFirstMay(job: Experiment) {
  if (
    ready(job) ||
    job.storm !== '2026-05-20' ||
    job.forcing !== 'radar' ||
    job.edits ||
    candidateKey(job.candidate) !== 'L0-12'
  )
    return
  const old =
    root + (job.factor === 1 ? 'preflight' : 'base') + '-2026-05-20-' + job.factor * stepLength + '/'
  if (!existsSync(old + 'run.json') || !existsSync(old + 'peak.bin') || !existsSync(old + 'frames.gz'))
    return
  const r = json<Run>(old + 'run.json')
  if (
    r.storm !== job.storm ||
    r.dx !== stepLength * job.factor ||
    candidateKey(r.candidate) !== 'L0-12' ||
    r.budget.relative >= 1e-9 ||
    r.budget.clip !== 0
  )
    return
  if (!existsSync(old + 'snapshot') || readFileSync(old + 'snapshot', 'utf8') !== signature) return
  mkdirSync(runPath(job), { recursive: true })
  for (const item of ['run.json', 'frames.gz', 'peak.bin'])
    writeFileSync(runPath(job) + item, readFileSync(old + item))
  writeFileSync(runPath(job) + 'complete', hash(job))
}
export async function batch(jobs: Experiment[], title: string) {
  const list = [...new Map(jobs.map((j) => [key(j), j])).values()]
  for (const job of list) reuseFirstMay(job)
  const todo = list.filter((job) => !ready(job))
  const queue = '.cache/queue/'
  mkdirSync(queue, { recursive: true })
  const total = todo.length
  const threads = Math.max(
    1,
    Math.min(8, Number(process.env.RAINPRINT_JOBS ?? Math.min(3, availableParallelism()))),
  )
  let completed = 0
  console.log(
    title,
    list.length,
    'cases,',
    list.length - total,
    'cached,',
    threads,
    'slots',
    'native',
    process.env.RAINPRINT_NATIVE === '1',
  )
  const start = performance.now()
  async function worker() {
    while (todo.length) {
      const job = todo.shift()!
      const name = queue + key(job)
      writeFileSync(name + '.json', JSON.stringify(job))
      console.log('Start', key(job))
      await new Promise<void>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/batch.ts', name + '.json'], {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        })
        let log = ''
        child.stdout.on('data', (chunk) => {
          log += String(chunk)
          writeFileSync(name + '.txt', log)
        })
        child.stderr.on('data', (chunk) => {
          log += String(chunk)
          writeFileSync(name + '.txt', log)
        })
        child.on('error', reject)
        child.on('close', (code) =>
          code === 0 && ready(job) ? resolve() : reject(new Error(key(job) + ' ' + log.slice(-1200))),
        )
      })
      console.log(
        'Done',
        ++completed + '/' + total,
        key(job),
        Math.round((performance.now() - start) / 1000),
        's',
      )
    }
  }
  await Promise.all(Array.from({ length: Math.min(todo.length, threads) }, worker))
  if (list.some((j) => !ready(j))) throw new Error('Missing job results')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--sign-first-replay') {
    for (const name of ['base-2026-05-20-16', 'preflight-2026-05-20-4']) {
      const dir = root + name + '/'
      if (existsSync(dir + 'run.json')) writeFileSync(dir + 'snapshot', signature)
    }
  } else execute(json<Experiment>(process.argv[2]))
}
