/** Reproduce the point picked in the README loop from its archived paths.
 * Projected mouse coordinates depend on the viewport. Save the click in
 * model metres so Node can ask the same question without a graphics device. */
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { bytes, folder, json } from './local-site.ts'
import { featured } from '../src/data.ts'
import { readTracks, traceAt, type XY } from '../src/model/tracks.ts'
import { readGrid, type Site } from '../src/model/site.ts'
import { percent } from '../src/view/format.ts'

export type Click = {
  minute: number
  target: XY
  labels: string[]
}
export const queryFile = 'results/gallery.json'
const loopFile = 'docs/media/trace.gif'
const sha256 = (source: Uint8Array) => createHash('sha256').update(source).digest('hex')

export function reproduceClick(click: Click, loopPath: string) {
  const { target, minute, labels } = click
  const site = json<Site>(folder + 'site.json')
  assert(target.x >= 0 && target.x < site.nx * site.dx && target.y >= 0 && target.y < site.ny * site.dx)
  const grid = readGrid(site, bytes('grid.gz'))
  const paths = bytes('trace-' + featured + '.gz')
  const q = traceAt(readTracks(paths), grid, minute, target)
  assert(q.samples > 0 && !q.counted)
  assert.equal(q.minute, minute)
  assert.deepEqual(
    labels,
    q.byCover.map((n) => percent(n / q.samples, 1)),
  )
  const loop = readFileSync(loopPath)
  assert.match(loop.toString('ascii', 0, 6), /^GIF8[79]a$/)
  assert(loop.length < 5_000_000)
  return {
    storm: featured,
    coordinates: 'Metres east and south from the model grid’s northwest corner',
    series: 'trace-' + featured + '.gz',
    seriesSha256: sha256(paths),
    click: { target, minute, labels },
    radiusM: q.radius,
    sampledTags: q.samples,
    blocks: q.blocks.length,
    classes: ['Roofs', 'Paving', 'Pervious and rail'],
    counts: q.byCover,
    loopSha256: sha256(loop),
  }
}

export function checkLoop() {
  const linked = readFileSync('README.md', 'utf8').includes('(' + loopFile + ')')
  if (!linked && !existsSync(queryFile) && !existsSync(loopFile)) return
  const record = json<ReturnType<typeof reproduceClick>>(queryFile)
  assert.deepEqual(
    record,
    reproduceClick(record.click, loopFile),
    'Loop no longer matches the replay or its sample',
  )
}
