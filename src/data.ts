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
export async function getAssets() {
  const studies = import.meta.glob<Study>('../results/validation.json', { import: 'default' })
  const loader = Object.values(studies)[0]
  const [site, gridData, buildings, streets, storms, replay, study] = await Promise.all([
    getJSON<Site>('site.json'),
    getBytes('grid.gz'),
    getBytes('buildings.gz'),
    getBytes('streets.gz'),
    getJSON<Storm[]>('storms.json'),
    getReplay(featured),
    loader ? loader() : null,
  ])
  return {
    site,
    grid: readGrid(site, gridData),
    buildings: readPacked<Footprint[]>(buildings),
    streets: readPacked<RoadLabel[]>(streets),
    storms,
    replay,
    study,
  }
}
export type Assets = Awaited<ReturnType<typeof getAssets>>
