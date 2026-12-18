import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { readPositions, readPlane, tagRoot, shipped, traceStamp } from './tag-experiment.ts'
import { trial, readExperiment, events, type Experiment } from './batch.ts'
import { selectedBatches } from '../src/model/sampling.ts'
import { sum } from '../src/model/statistics.ts'
import { thresholds, prepare } from '../src/model/hydrology.ts'
import { localSite } from './local-site.ts'
import { harmfulSources } from '../src/model/rainprint.ts'
import { featured } from '../src/data.ts'
import type { Weights } from '../src/model/optimize.ts'

export const checksum = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
export function storeWeights(
  root: string,
  pass: number[],
  through: Int32Array[],
  n: number,
  unit: number,
) {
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
  const save = (file: string, data: Float64Array) => {
    const plane = new Uint8Array(data.buffer)
    if (existsSync(root + file))
      assert.equal(
        checksum(readFileSync(root + file)),
        checksum(plane),
        'Tag field changed for ' + file,
      )
    writeFileSync(root + file, plane)
    return checksum(plane)
  }
  return { origin: save('origin.bin', origin), visited: save('visited.bin', via) }
}

export function loadWeights(root: string): Weights {
  const plane = (name: string) => {
    const b = readFileSync(root + name + '.bin')
    return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
  }
  return { origin: plane('origin'), visited: plane('visited') }
}

/** The design ranking needs tags only through the peak of the full reference
 * hydrograph. Check the identical tagged hydraulic field at this minute.
 * The later source-to-fate pass checks every minute and both field hashes. */
export function atPeak(j: Experiment) {
  assert.equal(j.factor, 1)
  const run = readExperiment(j)
  const { grid } = localSite()
  const mesh = prepare(grid, j.factor, j.candidate, [], j.storm)
  const n = mesh.nx * mesh.ny
  const m = run.peakMinute,
    root = tagRoot(j)
  if (!existsSync(root + traceStamp(m + 1)) && !existsSync(root + 'index.json'))
    throw new Error('Trace has not passed peak')
  const mask = new Uint8Array(readPlane(root, 'harmful.zst'))
  const h = new Float64Array(readPlane(root, 'peak.zst'))
  let measured = 0
  for (let i = 0; i < n; i++)
    if (mask[i]) {
      assert(h[i] >= thresholds[1])
      measured += h[i] * mesh.openArea[i]
    }
  assert.equal(measured, run.kpi.harmful)
  const tags = readPositions(root, m)
  const storm = events.find((s) => s.id === j.storm)!
  const volume = sum(storm.rain) * 0.001 * mesh.dx * mesh.dx * n
  const unit = volume / tags.length
  assert.equal(tags.length, n * selectedBatches(1))
  const { pass, footprint } = harmfulSources(mesh, tags, mask, unit)
  const through: Int32Array[] = []
  for (let i = 0; i <= m; i++) {
    const cells = i === m ? tags : readPositions(root, i)
    const row = new Int32Array(pass.length)
    for (let k = 0; k < pass.length; k++) row[k] = cells[pass[k]]
    through.push(row)
  }
  const hashes = storeWeights(root, pass, through, n, unit)
  return {
    storm: storm.id,
    minute: m,
    measured,
    estimated: footprint.total,
    contributors: pass.length,
    unit,
    hashes,
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(atPeak(trial(featured, 1, shipped())))
