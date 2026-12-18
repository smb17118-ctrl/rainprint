import assert from 'node:assert/strict'
import test from 'node:test'
import {
  urbanHazard,
  hazardClass,
  sampleHazard,
  sampleRGBAHazard,
  hazardAreas,
} from '../src/model/hazard.ts'

test('FD2321 urban debris term changes at 25 cm or above 2 m/s', () => {
  assert.equal(urbanHazard(0, 0, 0), 0)
  assert.equal(urbanHazard(0.2, 0.4, 0), 0.5)
  assert.equal(urbanHazard(0.2, 0.3, 0.4), 1.6)
  assert.equal(urbanHazard(0.25, 0, 0), 1.125)
  assert.equal(urbanHazard(0.5, 0.3, 0.4), 1.75)
  assert.deepEqual([0, 0.7499, 0.75, 1.249, 1.25, 2.5, 2.501].map(hazardClass), [0, 0, 1, 1, 2, 2, 3])
})
test('hazard uses simultaneous velocity and depth, omits dry cells and excludes roofs', () => {
  const a = new Float32Array(5),
    b = new Float32Array(5)
  sampleHazard(a, [0, 0.2, 0.25, 0.5, 1], [0, 0, 0, 0, 1.5], [0, 0, 0, 0, 0])
  sampleRGBAHazard(
    b,
    new Float32Array([0, 0, 0, 1, 0.2, 0, 0, 1, 0.25, 0, 0, 1, 0.5, 0, 0, 1, 1, 1.5, 0, 1]),
  )
  assert.deepEqual(a, b)
  sampleHazard(a, [0, 0, 0, 0, 2], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0])
  assert.deepEqual(a, b)
  assert.deepEqual(hazardAreas(a, new Float64Array([1, 2, 3, 4, 0])), [2, 3, 4, 0])
})
