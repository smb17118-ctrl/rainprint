/** P1 | Independent Float64 port of the closed-basin tagging check. */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { urbanBed, highRain } from './fixtures.ts'
import { Particles, seed0 } from '../src/model/particles.ts'
import { sum } from '../src/model/statistics.ts'

const width = 96,
  zone = 8,
  across = width / zone,
  zones = across ** 2
const f = urbanBed(width, width, 60)
const rainSeconds = 1800,
  end = 3600,
  batches = 20
const tags = new Particles(f.size, batches, highRain * rainSeconds * f.size * f.dx ** 2)
f.observer = tags
let next = 0
const started = performance.now()
while (f.seconds < end) {
  const wet = f.seconds < rainSeconds
  while (next < batches && f.seconds >= ((next + 0.5) * rainSeconds) / batches) {
    tags.releaseBatch()
    next++
  }
  f.advance(wet ? highRain : 0, (wet ? rainSeconds : end) - f.seconds)
}
const exact = Array<number>(zones).fill(0),
  traced = Array<number>(zones).fill(0)
const address = (c: number) => Math.floor((c % width) / zone) + Math.floor(c / (width * zone)) * across
for (let c = 0; c < f.size; c++) exact[address(c)] += f.h[c] * f.dx * f.dx
for (const c of tags.positions) {
  assert(c >= 0 && c < f.size)
  traced[address(c)] += tags.volume
}
assert.equal(tags.count, tags.positions.length)
const modeled = sum(exact),
  tagged = sum(traced)
const limit = exact.slice().sort((a, b) => b - a)[Math.floor(zones / 10)]
let xy = 0,
  xx = 0,
  yy = 0,
  pond = 0,
  taggedPond = 0
for (let i = 0; i < zones; i++) {
  const x = exact[i] - modeled / zones,
    y = traced[i] - tagged / zones
  xy += x * y
  xx += x * x
  yy += y * y
  if (exact[i] >= limit) {
    pond += exact[i]
    taggedPond += traced[i]
  }
}
const relative = (tagged - modeled) / modeled,
  pondedError = (taggedPond - pond) / pond
const r2 = (xy * xy) / (xx * yy)
const pass = Math.abs(relative) < 0.005 && r2 >= 0.995 && Math.abs(pondedError) < 0.02
const result = {
  pass,
  batches,
  seed: seed0,
  zoneWidth: zone * f.dx,
  zones,
  particles: tags.released,
  steps: f.steps,
  modeled,
  tagged,
  relative,
  r2,
  pond,
  taggedPond,
  pondedError,
}
console.log('P1', JSON.stringify(result), Math.round((performance.now() - started) / 1000) + ' s')
assert(pass, 'P1 tagging check failed')
writeFileSync('results/tagging.json', JSON.stringify({ ...result, exact, traced }, null, 2) + '\n')
