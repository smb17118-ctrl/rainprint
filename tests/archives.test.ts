import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { featured } from '../src/data.ts'
import { archives, attributionReport } from '../scripts/trace-report.ts'
import { bytes, folder, localSite, json } from '../scripts/local-site.ts'
import { checksum } from '../scripts/weight-fields.ts'
import { readPacked } from '../src/model/site.ts'
import { readTracks, traceAt } from '../src/model/tracks.ts'
import { type Rainprint, sourceClass, blockAreas, concentration } from '../src/model/rainprint.ts'
import { selectedBatches } from '../src/model/sampling.ts'
import { designStorms } from '../src/model/hydrology.ts'
import { sum } from '../src/model/statistics.ts'
import type { Suite } from '../src/model/summary.ts'

const data = archives(),
  suite = json<Suite>('results/suite.json')
const { grid, storms } = localSite()
const sites = [...storms, ...designStorms()]
const n = grid.site.nx * grid.site.ny
const close = (a: number, b: number) =>
  assert(Math.abs(a - b) < Math.max(1, Math.abs(b)) * 1e-9, a + ' vs ' + b)
const areas = blockAreas(grid)
const sourceCount = [0, 0, 0]
for (const c of grid.cover) sourceCount[sourceClass(c)]++

test('Each published trace has a source table and path archive with a distinct event', () => {
  const ids = data.map((d) => d.storm)
  assert(ids.includes(featured))
  assert.equal(ids.length, new Set(ids).size)
  const files = readdirSync(folder)
    .filter((f) => f.startsWith('trace-'))
    .sort()
  assert.deepEqual(
    files,
    ids.flatMap((id) => ['trace-' + id + '.gz', 'trace-' + id + '-sources.gz']).sort(),
  )
  const { body, figure } = attributionReport()
  assert.equal(body, readFileSync('docs/TRACE.md', 'utf8').replaceAll('\r\n', '\n'))
  assert.equal(figure, readFileSync('docs/media/rainprint.svg', 'utf8').replaceAll('\r\n', '\n'))
  assert(!/NaN|Infinity|undefined|&(?!amp;)/.test(figure))
})
for (const a of data)
  test(
    a.storm + ' | account for every origin and fate and replay every displayed sensor sample',
    () => {
      const event = sites.find((s) => s.id === a.storm)!
      const base = suite.models.find((m) => m.storm === a.storm && m.plan === 'base')!
      assert(event && base)
      const id = 'trace-' + a.storm
      const path = bytes(id + '.gz'),
        sources = bytes(id + '-sources.gz')
      assert.deepEqual(a.tracks, { bytes: path.length, sha256: checksum(path) })
      assert.deepEqual(a.sources, { bytes: sources.length, sha256: checksum(sources) })
      const record = readPacked<Rainprint>(sources)
      assert.equal(record.storm, a.storm)
      assert.equal(a.dx, grid.site.dx)
      assert.equal(record.dx, a.dx)
      assert.equal(a.steps, base.steps)
      assert.equal(record.minute, a.minute)
      assert.equal(record.tags, a.tags)
      assert.equal(a.tags, n * selectedBatches(1))
      assert.equal(record.unit, a.tagVolume)
      assert.equal(record.reference, base.kpi.harmful)
      assert.equal(a.reference, record.reference)
      assert.equal(a.minute, base.peakMinute)
      const { footprint, ledger } = record
      assert.deepEqual(a.ledger, ledger)
      assert.deepEqual(a.half, footprint.half)
      assert.deepEqual(a.byCover, footprint.byCover)
      close(a.estimated, footprint.total)
      close(sum(a.byCover), footprint.total)
      close(footprint.total, footprint.contributors * a.tagVolume)
      assert.equal(a.error, a.reference ? (a.estimated - a.reference) / a.reference : null)
      assert.equal(record.relative, a.error)
      assert.equal(footprint.fullArea, n * grid.site.dx ** 2)
      assert.equal(footprint.blocks.length, areas.size)
      assert.equal(new Set(footprint.blocks.map((b) => b.block)).size, areas.size)
      assert.deepEqual(concentration(footprint.blocks).half, a.half)
      for (const b of footprint.blocks) {
        assert.equal(areas.get(b.block)?.area, b.area)
        assert(b.amount >= 0)
        close(sum(b.byCover), b.amount)
      }
      for (let i = 0; i < 3; i++) {
        close(sum(footprint.blocks.map((b) => b.byCover[i])), a.byCover[i])
        close(sum(ledger.matrix[i]), sourceCount[i] * a.tagVolume * selectedBatches(1))
      }
      const b = base.budget
      assert.deepEqual(ledger.reference, [b.surface, b.storedBelow + b.soil, b.sewer, b.outflow])
      for (let i = 0; i < 4; i++) {
        close(sum(ledger.matrix.map((row) => row[i])), ledger.totals[i])
        close(ledger.fractions[i], (ledger.totals[i] - ledger.reference[i]) / b.rain)
      }
      assert.equal(ledger.largestFraction, Math.max(...ledger.fractions.map(Math.abs)))
      close(sum(ledger.totals), b.rain)
      close(a.tags * a.tagVolume, b.rain)
      const tracks = readTracks(path)
      assert.equal(tracks.nx, grid.site.nx)
      assert.equal(tracks.ny, grid.site.ny)
      assert.equal(tracks.sample, a.samples)
      assert.equal(tracks.origin.length, a.stored)
      assert(tracks.sample <= a.tags && a.stored <= tracks.sample)
      assert.equal(tracks.times.length, a.readings)
      assert(tracks.times.includes(a.minute))
      assert.equal(tracks.times.at(-1), event.rain.length)
      assert.equal(a.sites.length, grid.site.sensors.length)
      for (const [i, s] of grid.site.sensors.entries()) {
        const obs = event.observations[i]
        const minute = obs ? obs.peakSec / 60 : a.minute
        const q = traceAt(tracks, grid, minute, s)
        assert.equal(sum(q.byCover), q.samples)
        assert.equal(sum(q.blocks.map((row) => row.count)), q.samples)
        const info = a.sites[i]
        assert.equal(info.sensor, i)
        assert.equal(info.at, q.minute)
        assert.equal(info.samples, q.samples)
        assert.equal(info.paths, q.paths.length)
        assert.equal(info.blocks, q.blocks.length)
        assert.deepEqual(info.byCover, q.byCover)
        assert.equal(info.radius, q.radius)
        if (q.median == null) assert.equal(info.median, null)
        else close(info.median!, q.median)
        assert(!q.counted)
        assert.equal(record.census?.length, grid.site.sensors.length)
        const full = traceAt(tracks, grid, minute, s, record.census)
        assert(full.counted)
        assert.deepEqual(full.sampleByCover, q.byCover)
        assert.equal(q.sampleByCover, undefined)
        assert.equal(full.minute, q.minute)
        assert.equal(full.radius, q.radius)
        assert.deepEqual(full.paths, q.paths)
        assert.equal(sum(full.byCover), full.samples)
        assert.equal(sum(full.blocks.map((b) => b.count)), full.samples)
        assert(full.byCover.every((n, k) => n >= q.byCover[k]))
        const blocks = new Map(full.blocks.map((b) => [b.block, b.count]))
        assert.equal(blocks.size, full.blocks.length)
        for (const b of q.blocks) assert((blocks.get(b.block) ?? 0) >= b.count)
        const census = info.census
        assert.equal(census.samples, full.samples)
        assert.equal(census.blocks, full.blocks.length)
        assert.deepEqual(census.byCover, full.byCover)
        assert.equal(census.median, full.median)
        const gap = q.samples
          ? Math.max(
              ...q.byCover.map((n, k) => Math.abs(n / q.samples - full.byCover[k] / full.samples)),
            )
          : null
        assert.equal(census.largestShareGap, gap)
        const shifted = traceAt(tracks, grid, minute, { x: s.x + 0.01, y: s.y }, record.census)
        assert(!shifted.counted)
        assert.equal(shifted.sampleByCover, undefined)
        const other = traceAt(tracks, grid, full.minute ? 0 : tracks.times.at(-1)!, s, record.census)
        assert(!other.counted)
      }
    },
  )
