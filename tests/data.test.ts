import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { bytes, folder, json, localSite } from '../scripts/local-site.ts'
import { lonLat, sensorDepth, Surface, unpack } from '../src/model/site.ts'
import { sum } from '../src/model/statistics.ts'
import inventory from '../results/inventory.json' with { type: 'json' }
import domain from '../results/domain.json' with { type: 'json' }
import measurements from '../results/observations.json' with { type: 'json' }
import checks from '../results/crossings.json' with { type: 'json' }

const { grid, footprints, storms } = localSite()
const { site } = grid
test('processed files agree with download ledger, contain no private source fields and fit the byte budget', () => {
  const inputs = json<{
    processed: Record<string, { sha256: string; bytes: number }>
    sources: Record<string, { url: string }>
  }>('results/inputs.json')
  for (const [file, record] of Object.entries(inputs.processed)) {
    const payload = bytes(file)
    assert.equal(createHash('sha256').update(payload).digest('hex'), record.sha256, file)
    assert.equal(payload.byteLength, record.bytes)
  }
  for (const { url } of Object.values(inputs.sources)) {
    const source = new URL(url)
    assert.equal(source.protocol, 'https:')
    assert(!source.username && !source.password)
    if (source.pathname.startsWith('/resource/')) {
      const fields = source.searchParams.get('$select')
      assert(fields)
      assert.doesNotMatch(fields, /owner|address|phone|email|contact|\*/i)
    }
  }
  const total = sum(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => statSync(e.parentPath + '/' + e.name).size),
  )
  assert(total <= 30_000_000, 'Scenario exceeds 30 MB')
})
test('surveyed mesh encloses the coarse basin before and after the underpass correction', () => {
  assert(domain.included >= 0.95 && domain.conditionedIncluded >= 0.95)
  assert(!domain.touchesScanEdge)
  assert(Math.min(...domain.sensorMarginsM) >= 300)
  assert.equal(site.crs, 'EPSG:26918')
  assert.equal(site.dx, 4)
  assert.equal(site.nx * site.ny, grid.ground.length)
  assert.equal(
    sum(unpack(bytes('catchment.gz'))),
    Math.round(domain.conditionedCells * domain.conditionedIncluded),
  )
  const correction = checks.find((x) => x.street === '183 ST')?.underpass
  assert(correction && correction.changedM2 > 0 && correction.beforeMaxM - correction.afterMaxM > 2)
  const depths = new Float64Array(grid.ground.length)
  assert.equal(site.sensors.length, 4)
  for (const [k, sensor] of site.sensors.entries()) {
    assert.equal(grid.cover[sensor.cell], Surface.street)
    assert(sensor.sampleDistanceM <= 12)
    const [lon, lat] = lonLat(site, sensor.x, sensor.y)
    assert(Math.abs(sensor.lon - lon) < 0.00001 && Math.abs(sensor.lat - lat) < 0.00001)
    depths[sensor.cell] = 0.02
    assert.equal(sensorDepth(grid, depths, k), 0)
    depths[sensor.cell] = 1
    assert.equal(sensorDepth(grid, depths, k), 1 - sensor.offsetIn * 0.0254)
  }
})
test('building raster, land cover, inlet counts and block metadata are internally consistent', () => {
  assert.equal(inventory.buildingPolygons, footprints.length)
  assert.equal(sum(grid.inlets), inventory.inlets)
  assert.equal(site.existing.length, inventory.giConstructed)
  assert(inventory.inlets > 0 && inventory.giConstructed > 0)
  assert(Math.abs(inventory.rasterRoofM2 / inventory.footprintAreaM2 - 1) < 0.1)
  for (let i = 0; i < grid.cover.length; i++) {
    if (
      grid.cover[i] > 5 ||
      !grid.block[i] ||
      grid.building[i] > footprints.length ||
      Boolean(grid.building[i]) !== (grid.cover[i] === Surface.roof)
    )
      throw new Error('Invalid land cell ' + i)
    if (grid.building[i] && grid.inlets[i]) throw new Error('Inlet on a roof')
  }
  for (const [flags, h, , area, , poly] of footprints) {
    assert(flags < 8 && h > 0 && area >= 4 && poly.length >= 6)
  }
})
test('paired QC profiles retain actual timestamps, peaks, gaps and independent forcing totals', () => {
  const primary = storms.filter((s) => s.kind === 'event')
  assert.equal(primary.length, 4)
  assert.equal(primary.flatMap((s) => s.observations.filter(Boolean)).length, 15)
  assert(storms.filter((s) => s.kind === 'check').length >= 2)
  for (const [i, s] of storms.entries()) {
    assert(Math.abs(sum(s.rain) - s.mm) < 1e-5)
    assert(s.rain.every((v) => Number.isFinite(v) && v >= 0))
    assert(s.gaugeRain && s.gaugeRain.length === s.rain.length)
    assert.equal(s.observations.length, site.sensors.length)
    s.observations.forEach((o, j) => {
      assert.equal(o?.peakIn ?? null, measurements.storms[i].peaks[j])
      if (!o) return
      assert.equal(o.seconds.length, o.depthIn.length)
      assert(
        o.seconds.every((v, k) => v >= 0 && v <= 60 * s.rain.length && (!k || v > o.seconds[k - 1])),
      )
      assert(Math.abs(Math.max(...o.depthIn) - o.peakIn) < 0.02)
    })
  }
  assert.equal(measurements.deepestId, site.sensors[0].id)
  assert.equal(
    primary.find((s) => s.id === '2026-05-20')?.observations[0]?.peakIn,
    measurements.deepestIn,
  )
})
