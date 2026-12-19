import { mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { sparseBytes } from '../src/model/sparse.ts'
import { folder, localSite } from './local-site.ts'
import { readFrames, combine, type Frames } from '../src/model/frames.ts'
import { designStorms, prepare, type Candidate, type Treatment } from '../src/model/hydrology.ts'
import { simulate, type Run, type Hooks } from '../src/model/simulate.ts'
import { pathToFileURL } from 'node:url'
import { batchHooks } from './accelerator.ts'
import type { Storm } from '../src/model/site.ts'
import P from '../src/model/parameters.json' with { type: 'json' }
import { sampleHazard } from '../src/model/hazard.ts'

export function packFrames(nx: number, ny: number, frames: Map<number, Uint8Array>) {
  const times = Array.from(frames.keys()).sort((a, b) => a - b)
  const meta = Buffer.alloc(10 + times.length * 2)
  meta.writeUInt32LE(0x31504e52)
  meta.writeUInt16LE(nx, 4)
  meta.writeUInt16LE(ny, 6)
  meta.writeUInt16LE(times.length, 8)
  times.forEach((t, i) => meta.writeUInt16LE(t, 10 + 2 * i))
  return gzipSync(Buffer.concat([meta, ...times.map((t) => frames.get(t)!)]), { level: 9 })
}
function displayFrame(h: Float64Array) {
  const f = new Uint8Array(h.length)
  for (let c = 0; c < f.length; c++)
    if (h[c] >= P.displayDepth.value / 1000) f[c] = Math.min(255, Math.round(h[c] * 100))
  return f
}
export function record(
  id: string,
  factor: number,
  candidate: Candidate,
  edits: Treatment[] = [],
  name = 'base',
  hooks: Hooks = {},
  override?: Storm,
) {
  const { grid, footprints, storms } = localSite()
  const storm = override ?? [...storms, ...designStorms()].find((r) => r.id === id)
  if (!storm) throw new Error('Unknown storm ' + id)
  const mesh = prepare(grid, factor, candidate, edits, id)
  const prefix = name + '-' + id
  const frames = new Map<number, Uint8Array>()
  // Auxiliary record of the worst one-minute FD2321 hazard rating. This
  // observer never modifies the flow state, fitting inputs or selection.
  const hazard = factor === 1 ? new Float32Array(mesh.nx * mesh.ny) : null
  const schedule: number[][] = []
  const start = performance.now()
  let max = 0,
    peak = 0,
    lastPeak: Uint8Array | undefined
  const interval = Math.ceil(storm.rain.length / (id === '2026-05-20' ? 60 : 24))
  const { run, state } = simulate(mesh, footprints, storm, {
    ...batchHooks(),
    ...hooks,
    before: (st, dt, rate) => {
      if (storm.kind === 'design' && factor === 1 && !edits.length) schedule.push([dt, rate])
      hooks.before?.(st, dt, rate)
    },
    minute: (st, m, s) => {
      hooks.minute?.(st, m, s)
      if (hazard) {
        const { h, hu, hv } = st.flow
        sampleHazard(hazard, h, hu, hv)
      }
      if (m % interval === 0 || m === storm.rain.length) frames.set(m, displayFrame(st.flow.h))
      if (s.harmful > max) {
        peak = m
        max = s.harmful
        lastPeak = displayFrame(st.flow.h)
      }
      if (m % 10 === 0)
        console.log(
          prefix,
          m,
          st.flow.steps,
          Math.round((performance.now() - start) / 1000),
          'seconds wall',
        )
    },
  })
  if (lastPeak) frames.set(peak, lastPeak)
  const directory = '.cache/runs/' + prefix + '-' + mesh.dx + '/'
  mkdirSync(directory, { recursive: true })
  writeFileSync(directory + 'peak.bin', new Uint8Array(state.flow.peak.buffer))
  if (schedule.length) writeFileSync(directory + 'schedule.json', JSON.stringify(schedule))
  if (hazard) writeFileSync(directory + 'hazard.bin', new Uint8Array(hazard.buffer))
  const data = packFrames(mesh.nx, mesh.ny, frames)
  writeFileSync(directory + 'frames.gz', data)
  writeFileSync(directory + 'run.json', JSON.stringify(run))
  console.log(
    JSON.stringify({
      prefix,
      kpi: run.kpi,
      deepest: run.deepest,
      minutes: frames.size,
      bytes: data.length,
      budget: run.budget,
    }),
  )
  return { run, data }
}
function compress(values: Buffer, offset: number) {
  const regular = gzipSync(values, { level: 7 })
  const sparse = gzipSync(sparseBytes(values, offset), { level: 7 })
  return sparse.length < regular.length ? sparse : regular
}
export function deltaCode(frames: Uint8Array) {
  const b = gunzipSync(frames)
  if (b.readUInt32LE(0) !== 0x31504e52) throw new Error('Expected absolute frames')
  const n = b.readUInt16LE(4) * b.readUInt16LE(6)
  const offset = 10 + 2 * b.readUInt16LE(8)
  b.writeUInt32LE(0x32504e52)
  for (let i = b.length - 1; i >= offset + n; i--) b[i] -= b[i - n]
  const delta = compress(b, offset)
  return delta.byteLength < frames.byteLength ? delta : frames
}
export function publishReference(run: Run, frames: Uint8Array, name = 'base', base?: Frames) {
  const prefix = name + '-' + run.storm
  writeFileSync(folder + prefix + '.gz', base ? pairCode(frames, base) : deltaCode(frames))
  writeFileSync(
    folder + prefix + '.json',
    JSON.stringify(run, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(9)) : v)),
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = process.argv[2] ?? '2026-05-20'
  const { run, data } = record(id, Number(process.argv[3] ?? 1), { level: 'L0', capacity: 12 })
  // Standalone trials remain private. Only the verified suite publishes
  // labelled comparisons.
  console.log('Trial stored in .cache/runs', run.dx, 'm', data.length, 'bytes')
}

export function pairCode(frames: Uint8Array, base: Frames) {
  const decoded = readFrames(frames)
  const { nx, ny, length, time, values } = decoded
  const n = nx * ny
  combine(decoded, base, -1)
  const header = Buffer.alloc(10 + 2 * length)
  header.writeUInt32LE(0x33504e52, 0)
  header.writeUInt16LE(nx, 4)
  header.writeUInt16LE(ny, 6)
  header.writeUInt16LE(length, 8)
  time.forEach((v, i) => header.writeUInt16LE(v, 10 + 2 * i))
  const first = compress(Buffer.concat([header, values]), header.length)
  for (let i = values.length - 1; i >= n; i--) values[i] -= values[i - n]
  header.writeUInt32LE(0x34504e52, 0)
  const next = compress(Buffer.concat([header, values]), header.length)
  return first.byteLength <= next.byteLength ? first : next
}
