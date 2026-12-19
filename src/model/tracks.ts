import { unpack, type Grid } from './site.ts'
import { blankSources, sourceClass } from './rainprint.ts'
import { advanceSeed } from './particles.ts'

/** Sparse paths store actual minute states from release until exit. The
 * origin belongs to the fine land-cover grid. Positions use the solver grid. */
export type Tracks = {
  nx: number
  ny: number
  times: number[]
  sample: number
  origin: Uint32Array
  start: Uint16Array
  offset: Uint32Array
  locations: Uint32Array
}
export const trailMagic = 0x31545052
export function readTracks(raw: Uint8Array): Tracks {
  const b = unpack(raw)
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (view.getUint32(0, true) !== trailMagic) throw new Error('Invalid trace data')
  const nx = view.getUint16(4, true),
    ny = view.getUint16(6, true)
  const steps = view.getUint16(8, true)
  const count = view.getUint32(10, true),
    total = view.getUint32(14, true),
    sample = view.getUint32(18, true)
  if (!nx || !ny || steps < 2 || count > sample || total > b.length || count > total)
    throw new Error('Invalid path table')
  const times = Array.from({ length: steps }, (_, i) => view.getUint16(22 + 2 * i, true))
  if (times.some((t, i) => i > 0 && t <= times[i - 1])) throw new Error('Unordered observation times')
  let at = 22 + steps * 2
  const u24 = () => b[at++] | (b[at++] << 8) | (b[at++] << 16)
  const origin = new Uint32Array(count),
    start = new Uint16Array(count),
    offset = new Uint32Array(count + 1),
    locations = new Uint32Array(total)
  let j = 0
  for (let i = 0; i < count; i++) {
    start[i] = view.getUint16(at, true)
    const len = view.getUint16(at + 2, true)
    if (!len || start[i] + len > steps || j + len > total) throw new Error('Invalid trace span')
    at += 4
    origin[i] = u24()
    let c = u24()
    if (c >= nx * ny) throw new Error('Invalid trace cell')
    offset[i] = j
    locations[j++] = c
    for (let k = 1; k < len; k++) {
      const code = b[at++]
      if (code === 255) c = u24()
      else {
        const x = (c % nx) + (code & 15) - 7,
          y = Math.floor(c / nx) + (code >> 4) - 7
        if (x < 0 || x >= nx || y < 0 || y >= ny) throw new Error('Invalid trace step')
        c = x + y * nx
      }
      if (c >= nx * ny) throw new Error('Invalid trace cell')
      locations[j++] = c
    }
  }
  if (j !== total || at !== b.length) throw new Error('Truncated path table')
  offset[count] = j
  return { nx, ny, times, sample, origin, start, offset, locations }
}
export function nearest(time: number[], minute: number) {
  let best = 0
  for (let j = 1; j < time.length; j++)
    if (Math.abs(time[j] - minute) < Math.abs(time[best] - minute)) best = j
  return best
}
export type XY = { x: number; y: number }
export function cellPoint(c: number, nx: number, dx: number): XY {
  return { x: ((c % nx) + 0.5) * dx, y: (Math.floor(c / nx) + 0.5) * dx }
}
const distSq = (a: XY, b: XY) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export type SpotCensus = {
  target: XY
  radius: number
  minute: number
  samples: number
  byCover: number[]
  blocks: { block: number; count: number }[]
  median: number | null
}
export function traceAt(t: Tracks, grid: Grid, minute: number, target: XY, census?: SpotCensus[]) {
  const { origin, offset, locations, nx, start, times } = t
  const index = nearest(times, minute)
  const dx = (grid.site.nx * grid.site.dx) / nx
  const bins = [24, 40, 64, 96].map((r) => ({ radius: r, ids: [] as number[] }))
  for (let p = 0; p < origin.length; p++) {
    const j = offset[p] + index - start[p]
    if (j < offset[p] || j >= offset[p + 1]) continue
    const cell = locations[j]
    const x = ((cell % nx) + 0.5) * dx
    if (Math.abs(x - target.x) > 96) continue
    const d2 = (x - target.x) ** 2 + ((Math.floor(cell / nx) + 0.5) * dx - target.y) ** 2
    for (const b of bins) if (d2 <= b.radius * b.radius) b.ids.push(p)
  }
  const { radius, ids } = bins.find((b) => b.ids.length >= 36) ?? bins[bins.length - 1]
  const byCover = blankSources()
  const amounts = new Map<number, number>()
  const candidates: { id: number; length: number; rank: number }[] = []
  for (const id of ids) {
    const from = origin[id]
    const block = grid.block[from]
    amounts.set(block, (amounts.get(block) ?? 0) + 1)
    byCover[sourceClass(grid.cover[from])]++
    const a = cellPoint(from, grid.site.nx, grid.site.dx)
    const length = Math.sqrt(distSq(a, target))
    // Distribution statistics above use every matching path. The displayed
    // subset includes long trajectories so people can follow distant sources.
    candidates.push({
      id,
      length,
      rank: Math.sqrt(length + dx) * (advanceSeed(Math.imul(id + 17, 2654435761)) / 4294967296),
    })
  }
  const blocks = [...amounts.entries()]
    .map(([block, count]) => ({ block, count }))
    .sort((a, b) => b.count - a.count || a.block - b.block)
  const lengths = candidates.map((c) => c.length).sort((a, b) => a - b)
  const median = lengths.length
    ? (lengths[(lengths.length - 1) >> 1] + lengths[lengths.length >> 1]) / 2
    : null
  const paths = candidates
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 72)
    .map(({ id }) => {
      const points = [cellPoint(origin[id], grid.site.nx, grid.site.dx)]
      let last = -1
      for (let j = offset[id]; j <= offset[id] + index - start[id]; j++) {
        const c = locations[j]
        if (c !== last) {
          const step = cellPoint(c, nx, dx)
          if (distSq(step, points[points.length - 1]) > 0) points.push(step)
          last = c
        }
      }
      return { points, weight: 1 }
    })
    .filter((path) => path.points.length > 1)
  // A sensor count is valid only on its original support. Never transfer
  // it to a nearby puddle, a different radius, or another sampled minute.
  const counted = census?.find(
    (a) =>
      a.minute === times[index] &&
      a.radius === radius &&
      a.target.x === target.x &&
      a.target.y === target.y,
  )
  return {
    target,
    minute: times[index],
    dx,
    radius,
    counted: !!counted,
    // Preserve the actual trajectory subset for a same-place, same-minute
    // comparison. Only expose a full count on an exact match above.
    sampleByCover: counted ? byCover : undefined,
    byCover: counted?.byCover ?? byCover,
    blocks: counted?.blocks ?? blocks,
    samples: counted?.samples ?? ids.length,
    paths,
    median: counted ? counted.median : median,
  }
}
export type TraceQuery = ReturnType<typeof traceAt>

export function shadeBlocks(grid: Grid, rows: { block: number; value: number }[], target: Uint8Array) {
  const heat = new Uint8Array(65536)
  const top = Math.max(...rows.map((row) => row.value), 0)
  if (top)
    for (const row of rows) {
      if (row.value > 0) heat[row.block] = Math.round(50 + 205 * Math.sqrt(row.value / top))
    }
  for (let i = 0; i < grid.block.length; i++) target[i] = heat[grid.block[i]]
}
