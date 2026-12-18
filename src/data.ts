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
  const response = await fetch(path + name)
  if (!response.ok) throw new Error('Cannot open ' + name)
  return response
}
export const getBytes = async (name: string) => new Uint8Array(await (await file(name)).arrayBuffer())
export const getJSON = async <T>(name: string): Promise<T> => (await file(name)).json()
export type Replay = { run: Run; frames: Frames }
export async function getReplay(id: string, plan = 'base', base?: Frames): Promise<Replay> {
  const key = plan + '-' + id
  const [run, bytes] = await Promise.all([getJSON<Run>(key + '.json'), getBytes(key + '.gz')])
  // Sensor peaks match the time support used for the validation hydrograph.
  run.deepest = run.deepest.map((_, k) => Math.max(...run.series.map((v) => v.sensor[k])))
  return { run, frames: readFrames(bytes, base) }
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
export async function getAssets() {
  const studies = import.meta.glob<Study>('../results/validation.json', { import: 'default' })
  const loader = Object.values(studies)[0]
  const catalogs = import.meta.glob<Suite>('../results/suite.json', { import: 'default' })
  const getList = Object.values(catalogs)[0]
  const [site, gridData, buildings, streets, storms, replay, study, suite] = await Promise.all([
    getJSON<Site>('site.json'),
    getBytes('grid.gz'),
    getBytes('buildings.gz'),
    getBytes('streets.gz'),
    getJSON<Storm[]>('storms.json'),
    getReplay(featured),
    loader ? loader() : null,
    getList ? getList() : null,
  ])
  return {
    site,
    grid: readGrid(site, gridData),
    buildings: readPacked<Footprint[]>(buildings),
    streets: readPacked<RoadLabel[]>(streets),
    storms: [...storms, ...designStorms()],
    replay,
    study,
    suite,
  }
}
export type Assets = Awaited<ReturnType<typeof getAssets>>
