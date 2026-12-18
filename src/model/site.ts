import { gunzipSync, strFromU8 } from 'fflate'

export type Sensor = {
  id: string
  name: string
  lat: number
  lon: number
  x: number
  y: number
  cell: number
  offsetIn: number
  sampleDistanceM: number
  streetZ: number
  sensorGroundZ: number
}
export type Site = {
  id: string
  nx: number
  ny: number
  dx: number
  floor: number
  bounds: number[]
  crs: string
  lonLatCorners: number[][]
  sensors: Sensor[]
  existing: [number, string, number, string][]
}
export type Grid = {
  site: Site
  ground: Uint16Array
  building: Uint16Array
  block: Uint16Array
  length: Uint16Array
  cover: Uint8Array
  inlets: Uint8Array
}
export type Footprint = [
  flags: number,
  heightDm: number,
  baseCm: number,
  areaM2: number,
  block: number,
  ring: number[],
  holes: number[][],
]
export type RoadLabel = [name: string, x: number, y: number, angle: number, length: number]
export type Profile = {
  start: string
  depthIn: number[]
  seconds: number[]
  peakIn: number
  peakSec: number
  durationMin: number[]
}
export type Storm = {
  id: string
  start: string
  kind: 'event' | 'check' | 'design'
  rain: number[]
  mm: number
  gaugeStation: string | null
  gaugeRain: number[] | null
  gauges: Record<string, { coverage: number; mm: number | null }>
  observations: (Profile | null)[]
}
export const Surface = { yard: 0, roof: 1, street: 2, paved: 3, park: 4, rail: 5 } as const

/** Some servers set Content-Encoding for .gz and the browser decodes it for us. */
export function unpack(bytes: Uint8Array) {
  return bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes
}
export function readPacked<T>(bytes: Uint8Array): T {
  return JSON.parse(strFromU8(unpack(bytes))) as T
}
export function readGrid(site: Site, bytes: Uint8Array): Grid {
  const raw = unpack(bytes)
  const size = site.nx * site.ny
  if (raw.byteLength !== size * 10) throw new Error('Scenario grid failed length check')
  const u16 = (band: number) => new Uint16Array(raw.buffer, raw.byteOffset + 2 * size * band, size)
  return {
    site,
    ground: u16(0),
    building: u16(1),
    block: u16(2),
    length: u16(3),
    cover: raw.subarray(8 * size, 9 * size),
    inlets: raw.subarray(9 * size),
  }
}

export function sensorDepth(grid: Grid, depth: ArrayLike<number>, k: number) {
  const sensor = grid.site.sensors[k]
  return Math.max(0, depth[sensor.cell] - sensor.offsetIn * 0.0254)
}

/** Local metre offsets measured east and south from the NW corner. */
export function lonLat(site: Site, x: number, y: number): [number, number] {
  const [nw, ne, sw, se] = site.lonLatCorners
  const u = x / (site.nx * site.dx),
    v = y / (site.ny * site.dx)
  const axis = (j: number) =>
    (1 - v) * ((1 - u) * nw[j] + u * ne[j]) + v * ((1 - u) * sw[j] + u * se[j])
  return [axis(0), axis(1)]
}
