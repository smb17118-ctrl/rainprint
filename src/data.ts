import {
  readGrid,
  readPacked,
  type Footprint,
  type RoadLabel,
  type Storm,
  type Site,
} from './model/site.ts'
import { readFrames, type Frames } from './model/frames.ts'
import type { Run } from './model/simulate.ts'
import type { Study } from '../scripts/observational.ts'
import { designStorms } from './model/hydrology.ts'
import type { Suite } from './model/summary.ts'
import type { PortfolioFile, ComparisonSet } from './model/portfolios.ts'

export const path = './scenarios/hollis/'
export const repo = 'https://github.com/smb17118-ctrl/rainprint'
export const live = 'https://smb17118-ctrl.github.io/rainprint/'
export const featured = '2026-05-20'
export const available = [featured]
export function traceIds(): string[] {
  const results = import.meta.glob('../results/trace-*.json')
  return Object.keys(results).map((name) => name.slice(name.lastIndexOf('/trace-') + 7, -5))
}
async function file(name: string) {
  const opening = typeof document === 'undefined' ? null : document.getElementById('opening')
  const pending = (opening as { pending?: Map<string, Promise<Response | null>> } | null)?.pending
  const early = pending?.get(name)
  pending?.delete(name)
  const response = (early && (await early)) || (await fetch(path + name))
  if (!response.ok) throw new Error('Cannot open ' + name)
  return response
}
export const getBytes = async (name: string) => {
  const response = await file(name)
  // On a fresh visit the replay alone expands to tens of MB. Let the
  // browser stream and inflate independent assets as their bytes arrive.
  // Servers with HTTP Content-Encoding have already removed that layer.
  const wrapped = response.headers.get('content-encoding')?.toLowerCase()
  if (name.endsWith('.gz') && response.body && !wrapped && typeof DecompressionStream !== 'undefined') {
    const output = response.body.pipeThrough(new DecompressionStream('gzip'))
    return new Uint8Array(await new Response(output).arrayBuffer())
  }
  return new Uint8Array(await response.arrayBuffer())
}
export const getJSON = async <T>(name: string): Promise<T> => (await file(name)).json()
export type Replay = { run: Run; frames: Frames }
async function summary(key: string) {
  const run = await getJSON<Run>(key + '.json')
  // Sensor peaks match the time support used for the validation hydrograph.
  run.deepest = run.deepest.map((_, k) => Math.max(...run.series.map((v) => v.sensor[k])))
  return run
}
async function replayFor(key: string, report: Promise<Run>, base?: Frames): Promise<Replay> {
  const [run, bytes] = await Promise.all([report, getBytes(key + '.gz')])
  return { run, frames: readFrames(bytes, base, true) }
}
export function getReplay(id: string, plan = 'base', base?: Frames) {
  const key = plan + '-' + id
  return replayFor(key, summary(key), base)
}
export type DesignAssets = { plans: PortfolioFile; placements: ComparisonSet | null; samples: number[] }
export async function getDesign(): Promise<DesignAssets> {
  const controls = import.meta.glob<{ result: ComparisonSet; samples: { avoided: number }[] }>(
    '../results/placements.json',
    {
      import: 'default',
    },
  )
  const loader = Object.values(controls)[0]
  const [bytes, control] = await Promise.all([getBytes('plans.gz'), loader ? loader() : null])
  return {
    plans: readPacked<PortfolioFile>(bytes),
    placements: control?.result ?? null,
    samples: control?.samples.map((t) => t.avoided) ?? [],
  }
}
export type FirstReading = { site: Site; storm: Storm; run: Run }
export async function getAssets(onReading?: (reading: FirstReading) => void) {
  const studies = import.meta.glob<Study>('../results/validation.json', { import: 'default' })
  const loader = Object.values(studies)[0]
  const catalogs = import.meta.glob<Suite>('../results/suite.json', { import: 'default' })
  const getList = Object.values(catalogs)[0]
  // Make the actual sensor result available while the large maps stream.
  const key = 'base-' + featured
  const report = summary(key)
  const first = Promise.all([getJSON<Site>('site.json'), getJSON<Storm[]>('storms.json'), report]).then(
    ([site, storms, run]) => {
      const storm = storms.find((s) => s.id === featured)
      if (!storm) throw new Error('Missing opening storm')
      onReading?.({ site, storm, run })
      return { site, storms }
    },
  )
  const [{ site, storms }, gridData, buildings, streets, replay, study, suite] = await Promise.all([
    first,
    getBytes('grid.gz'),
    getBytes('buildings.gz'),
    getBytes('streets.gz'),
    replayFor(key, report),
    loader ? loader() : null,
    getList ? getList() : null,
  ])
  performance.mark('assets')
  const grid = readGrid(site, gridData)
  const footprints = readPacked<Footprint[]>(buildings)
  const labels = readPacked<RoadLabel[]>(streets)
  performance.mark('geometry')
  return {
    site,
    grid,
    buildings: footprints,
    streets: labels,
    storms: [...storms, ...designStorms()],
    replay,
    study,
    suite,
  }
}
export type Assets = Awaited<ReturnType<typeof getAssets>>
