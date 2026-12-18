import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { folder, json, localSite } from './local-site.ts'
import { events, key, readExperiment, trial, type Experiment } from './batch.ts'
import { readPlane, readPositions, tagRoot, shipped, type TraceRecord } from './tag-experiment.ts'
import { prepare, thresholds } from '../src/model/hydrology.ts'
import { rainCell, rainprint } from '../src/model/rainprint.ts'
import { readTracks, traceAt } from '../src/model/tracks.ts'
import { packTracks, selectPaths } from './pack-tracks.ts'
import { mainIds } from '../src/model/protocol.ts'
import { featured } from '../src/data.ts'
import assert from 'node:assert/strict'

const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
export const stride = (id: string, num: number) =>
  id === featured ? 1 : Math.max(1, Math.ceil(num / 100))
export const sampleSize = (id: string) => (id === featured ? 75000 : 38000)
export function analyze(
  j: Experiment,
  publish = false,
  requests = sampleSize(j.storm),
  delta?: number,
  weights = false,
) {
  const { grid, storms } = localSite()
  const root = tagRoot(j)
  const trace = json<TraceRecord>(root + 'index.json')
  const mesh = prepare(grid, j.factor, j.candidate, [], j.storm)
  const { run, minutes, tagWeight: unit, tags, peak } = trace
  assert.equal(run.dx, mesh.dx)
  assert.equal(run.storm, j.storm)
  assert.deepEqual(run.candidate, j.candidate)
  const n = mesh.nx * mesh.ny
  const mask = new Uint8Array(readPlane(root, 'harmful.zst'))
  const state = new Float64Array(readPlane(root, 'peak.zst'))
  const positions = readPositions(root, peak)
  const final = readPositions(root, minutes)
  assert.equal(final.length, tags)
  assert.equal(mask.length, n)
  let harmful = 0
  for (let c = 0; c < n; c++)
    if (mask[c]) {
      assert(state[c] >= thresholds[1])
      harmful += mesh.openArea[c] * state[c]
    }
  assert.equal(harmful, run.kpi.harmful)
  assert(Math.abs((tags * unit) / run.budget.rain - 1) < 1e-9)
  const { pass, summary } = rainprint(mesh, run, positions, mask, final, unit)
  const ids = selectPaths(tags, requests)
  const origins = ids.map((p) => rainCell(mesh, p))
  const interval = delta ?? stride(j.storm, minutes)
  const special = new Set([0, peak, minutes])
  const storm = storms.find((s) => s.id === j.storm)
  for (const o of storm?.observations ?? []) if (o) special.add(Math.round(o.peakSec / 60))
  const times: number[] = [],
    frames: Int32Array[] = []
  const saveWeights = weights && j.factor === 1
  const through: Int32Array[] = []
  for (let m = 0; m <= minutes; m++) {
    const frame = m % interval === 0 || special.has(m)
    const path = saveWeights && m <= peak
    if (!path && !frame) continue
    const cells = m === peak ? positions : m === minutes ? final : readPositions(root, m)
    if (frame) {
      times.push(m)
      const data = new Int32Array(ids.length)
      for (let p = 0; p < data.length; p++) data[p] = cells[ids[p]]
      frames.push(data)
    }
    if (path) {
      const row = new Int32Array(pass.length)
      for (let k = 0; k < pass.length; k++) row[k] = cells[pass[k]]
      through.push(row)
    }
  }
  if (saveWeights) {
    // Count a tag once per cell it visited, including the cell it rained on.
    // This field is for ranking. Its sum is not a conserved volume.
    const via = new Float64Array(n),
      origin = new Float64Array(n)
    const seen = new Int32Array(n).fill(-1)
    for (let k = 0; k < pass.length; k++) {
      const from = pass[k] % n
      origin[from] += unit
      via[from] += unit
      seen[from] = k
      for (const row of through) {
        const c = row[k]
        if (c < 0 || seen[c] === k) continue
        via[c] += unit
        seen[c] = k
      }
    }
    writeFileSync(root + 'origin.bin', new Uint8Array(origin.buffer))
    writeFileSync(root + 'visited.bin', new Uint8Array(via.buffer))
  }
  const blob = packTracks(mesh.nx, mesh.ny, times, origins, frames)
  const tracks = readTracks(blob)
  assert.equal(tracks.sample, ids.length)
  let p = 0
  for (let i = 0; i < ids.length; i++) {
    let written = 0
    for (let k = 0; k < times.length; k++) {
      if (frames[k][i] < 0) continue
      if (!written) {
        assert.equal(tracks.origin[p], origins[i])
        assert.equal(tracks.start[p], k)
      }
      assert.equal(tracks.locations[tracks.offset[p] + written], frames[k][i])
      written++
    }
    if (written) {
      assert.equal(written, tracks.offset[p + 1] - tracks.offset[p])
      p++
    }
  }
  assert.equal(p, tracks.origin.length)
  const targetMinute = storm?.observations[0]?.peakSec ? storm.observations[0].peakSec / 60 : peak
  const sensors = grid.site.sensors.map((s, i) => {
    const obs = storm?.observations[i]
    const q = traceAt(tracks, grid, obs ? obs.peakSec / 60 : targetMinute, s)
    return {
      sensor: i,
      at: q.minute,
      radius: q.radius,
      samples: q.samples,
      paths: q.paths.length,
      blocks: q.blocks.length,
      median: q.median,
      byCover: q.byCover,
    }
  })
  const data = gzipSync(JSON.stringify(summary), { level: 9 })
  const directory = publish ? folder : root
  if (publish) {
    assert.equal(j.factor, 1, 'Only full-resolution traces can be published')
    const baseline = readExperiment(j)
    assert.equal(run.steps, baseline.steps)
    assert.deepEqual(run.kpi, baseline.kpi)
    assert.deepEqual(run.budget, baseline.budget)
    assert.deepEqual(run.series, baseline.series)
  }
  const prefix = directory + 'trace-' + j.storm
  writeFileSync(prefix + '.gz', blob)
  writeFileSync(prefix + '-sources.gz', data)
  const result = {
    storm: j.storm,
    dx: run.dx,
    steps: run.steps,
    minute: peak,
    tagVolume: unit,
    tags,
    samples: ids.length,
    interval,
    readings: times.length,
    sites: sensors,
    stored: tracks.origin.length,
    reference: harmful,
    estimated: summary.footprint.total,
    error: summary.relative,
    half: summary.footprint.half,
    byCover: summary.footprint.byCover,
    ledger: summary.ledger,
    tracks: { bytes: blob.byteLength, sha256: digest(blob) },
    sources: { bytes: data.byteLength, sha256: digest(data) },
  }
  const checks = publish ? 'results/' : root
  mkdirSync(checks, { recursive: true })
  writeFileSync(checks + 'trace-' + j.storm + '.json', JSON.stringify(result, null, 2) + '\n')
  console.log(
    j.storm,
    run.dx + ' m',
    summary.relative,
    'harm error',
    summary.ledger.largestFraction,
    'fate residual relative to rain',
    summary.footprint.half,
    sensors[0],
    blob.byteLength,
    'bytes',
  )
  return result
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const factor = Number(process.env.RAINPRINT_FACTOR ?? 1)
  const c = shipped()
  const ids = process.argv.slice(2).filter((id) => !id.startsWith('--'))
  const publish = process.argv.includes('--publish')
  const weights = process.argv.includes('--weights')
  for (const id of ids.length
    ? ids
    : [...mainIds, ...events.filter((s) => s.kind === 'design').map((s) => s.id)]) {
    const j = trial(id, factor, c)
    analyze(j, publish, undefined, undefined, id === featured || weights)
  }
}
