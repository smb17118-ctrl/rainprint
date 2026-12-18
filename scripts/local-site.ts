import { readFileSync } from 'node:fs'
import { readGrid, readPacked, type Site, type Storm, type Footprint } from '../src/model/site.ts'
export const folder = 'public/scenarios/hollis/'
export const bytes = (path: string) => readFileSync(folder + path)
export function json<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8'))
}
export function localSite() {
  const site = json<Site>(folder + 'site.json')
  const grid = readGrid(site, bytes('grid.gz'))
  const footprints = readPacked<Footprint[]>(bytes('buildings.gz'))
  const storms = json<Storm[]>(folder + 'storms.json')
  return { grid, footprints, storms }
}
