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

export const path = './scenarios/hollis/'
export const repo = 'https://github.com/smb17118-ctrl/rainprint'
export const live = 'https://smb17118-ctrl.github.io/rainprint/'
export const featured = '2026-05-20'
export const available = [featured]
async function file(name: string) {
  const response = await fetch(path + name)
  if (!response.ok) throw new Error('Cannot open ' + name)
  return response
}
export const getBytes = async (name: string) => new Uint8Array(await (await file(name)).arrayBuffer())
export const getJSON = async <T>(name: string): Promise<T> => (await file(name)).json()
export type Replay = { run: Run; frames: Frames }
export async function getReplay(id: string, plan = 'base'): Promise<Replay> {
  const key = plan + '-' + id
  const [run, bytes] = await Promise.all([getJSON<Run>(key + '.json'), getBytes(key + '.gz')])
  return { run, frames: readFrames(bytes) }
}
export async function getAssets() {
  const [site, gridData, buildings, streets, storms, replay] = await Promise.all([
    getJSON<Site>('site.json'),
    getBytes('grid.gz'),
    getBytes('buildings.gz'),
    getBytes('streets.gz'),
    getJSON<Storm[]>('storms.json'),
    getReplay(featured),
  ])
  return {
    site,
    grid: readGrid(site, gridData),
    buildings: readPacked<Footprint[]>(buildings),
    streets: readPacked<RoadLabel[]>(streets),
    storms,
    replay,
  }
}
export type Assets = Awaited<ReturnType<typeof getAssets>>
