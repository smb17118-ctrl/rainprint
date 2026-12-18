import test from 'node:test'
import assert from 'node:assert/strict'
import { readFrames, displayDepth } from '../src/model/frames.ts'
import { bytes, folder, localSite, json } from '../scripts/local-site.ts'
import type { Run } from '../src/model/simulate.ts'
import { featured, available } from '../src/data.ts'
import { timeName, measured, Units } from '../src/view/format.ts'
import { View } from '../src/view/map.ts'
import { designStorms } from '../src/model/hydrology.ts'
import { packFrames, deltaCode, pairCode } from '../scripts/reference.ts'
const { grid, storms } = localSite()
test('temporal difference encoding restores wetting, drying and byte wrap exactly', () => {
  const a = Uint8Array.from({ length: 2000 }, (_, i) => (i * i * i + 7) % 256)
  const frames = new Map([
    [0, new Uint8Array(a.length)],
    [7, a],
    [12, a.map((v) => v + 250)],
    [25, new Uint8Array(a.length)],
  ])
  const absolute = packFrames(100, 20, frames)
  const coded = deltaCode(absolute)
  assert(coded.length < absolute.length)
  assert.deepEqual(readFrames(coded), readFrames(absolute))
})
for (const id of available)
  test('replay and model agree on support and dimensions for ' + id, () => {
    const storm = [...storms, ...designStorms()].find((s) => s.id === id)!
    const run = json<Run>(folder + 'base-' + id + '.json')
    const frames = readFrames(bytes('base-' + id + '.gz'))
    assert.equal(run.storm, id)
    assert.equal(frames.nx * run.dx, grid.site.nx * grid.site.dx)
    assert.equal(frames.ny * run.dx, grid.site.ny * grid.site.dx)
    assert.equal(frames.time[0], 0)
    assert.equal(frames.time.at(-1), storm.rain.length)
    assert.equal(run.series.length, storm.rain.length + 1)
    assert(run.budget.relative < 1e-9 && run.budget.clip === 0)
    assert(run.series.every((s) => s.sensor.length === grid.site.sensors.length))
    assert.equal(displayDepth(frames, 0, 0), 0)
    assert(frames.values.some((v) => v > 0))
    assert(frames.time.includes(run.peakMinute))
  })
test('replay uses New York clock, sample gaps and sensor units', () => {
  const storm = storms.find((s) => s.id === featured)!
  assert.equal(timeName(storm, 0), '6:00 PM')
  const o = storm.observations[0]!
  assert.equal(measured(o, 0), null)
  assert.equal(measured(null, 100), null)
  const u = new Units()
  assert.equal(u.d(measured(o, o.peakSec / 60)!, 2), '46.14 in')
  u.metric = true
  assert.equal(u.d(0.0254, 2), '2.54 cm')
  assert.equal(measured({ ...o, seconds: [0, 600], depthIn: [1, 8] }, 4), null)
})
test('sensor-to-screen projection reverses on registered terrain', () => {
  const view = new View(grid)
  view.layout(1440, 780, 512, 370, 1024)
  view.focus(1100, 2200, 720)
  const anchor = grid.site.sensors[0]
  const p = view.project(anchor.x, anchor.y),
    q = view.screenToWorld(p.x, p.y)
  assert(Math.hypot(anchor.x - q.x, anchor.y - q.y) < 1)
})

test('Paired centimetre frames round-trip extra peak times and signed differences', () => {
  const n = 12
  const base = readFrames(
    packFrames(
      4,
      3,
      new Map([
        [0, new Uint8Array(n)],
        [5, new Uint8Array(n).fill(255)],
        [17, new Uint8Array(n).fill(9)],
      ]),
    ),
  )
  const raw = packFrames(
    4,
    3,
    new Map([
      [0, new Uint8Array(n)],
      [5, new Uint8Array(n).fill(1)],
      [7, new Uint8Array(n).map((_, i) => i * 23)],
      [17, new Uint8Array(n).fill(220)],
    ]),
  )
  const encoded = pairCode(raw, base)
  assert.throws(() => readFrames(encoded), /Missing baseline/)
  assert.deepEqual(readFrames(encoded, base), readFrames(raw))
  assert.throws(() => readFrames(encoded, { ...base, ny: 12 }), /Incompatible/)
})
