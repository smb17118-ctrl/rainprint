import assert from 'node:assert/strict'
import { test } from 'node:test'
import { surfaceRanks, checkShares } from '../src/model/sample-check.ts'

test('A tie and a change of leading cover are separate facts', () => {
  const tied = checkShares([3, 3, 0], [4, 5, 2])!
  assert.deepEqual(tied.subset.leaders, [0, 1])
  assert.equal(tied.subset.margin, 0)
  assert(tied.tie && !tied.disjoint)
  assert.equal(tied.gap, 2 / 11)
  const reversed = checkShares([2, 3, 3], [4, 3, 3])!
  assert(reversed.tie && reversed.disjoint)
  const unique = checkShares([2, 5, 1], [8, 5, 4])!
  assert(!unique.tie && unique.disjoint)
  assert.equal(unique.subset.margin, 3)
  assert.equal(checkShares([1, 1, 1], [10, 10, 10])!.gap, 0)
})
test('Empty circles have no leading cover and inconsistent counts fail', () => {
  assert.equal(surfaceRanks([0, 0, 0]), null)
  assert.equal(checkShares([0, 0, 0], [0, 1, 2]), null)
  assert.throws(() => checkShares([1, 2, 3], [0, 5, 7]), /exceeds/)
  for (const c of [[1], [0, 0, -1], [1, 2, 0.01], [NaN, 2, 3]]) assert.throws(() => surfaceRanks(c))
})
