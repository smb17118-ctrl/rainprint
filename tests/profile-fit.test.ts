import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profileFit } from '../src/model/profile-fit.ts'
import { efficiencyText } from '../src/view/format.ts'
import { nse, sum } from '../src/model/statistics.ts'

function curve(obs: number[], prediction: number[]) {
  return {
    samples: obs.length,
    nse: nse(obs, prediction),
    sse: sum(obs.map((x, i) => (x - prediction[i]) ** 2)),
    obsSum: sum(obs),
    obsSquare: sum(obs.map((x) => x * x)),
  }
}

test('the score retains the sign of a near-zero efficiency in tables', () => {
  assert.equal(efficiencyText(-0.0000222, 3), '-2.2e-5')
  assert.equal(efficiencyText(0.0000222), '2.2e-5')
  assert.equal(efficiencyText(0), '0.00')
  assert.equal(efficiencyText(null), '—')
  assert.equal(efficiencyText(-0.379), '-0.38')
})

test('pooled NSE can mask a poor fit within every individual flood', () => {
  const a = [0, 2],
    b = [12, 14],
    pa = [2, 0],
    pb = [14, 12]
  assert(nse([...a, ...b], [...pa, ...pb])! > 0.8)
  const rows = [curve(a, pa), curve(b, pb)]
  assert.deepEqual(profileFit(rows), { scored: 2, worse: 2, withinNse: -3 })
  assert.deepEqual(profileFit([curve(a, a), curve(b, b)]), { scored: 2, worse: 0, withinNse: 1 })
})

test('a constant profile still adds prediction error despite having no individual score', () => {
  const constant = curve([3, 3], [2, 2])
  assert.deepEqual(profileFit([constant]), { scored: 0, worse: 0, withinNse: null })
  assert.deepEqual(profileFit([constant, curve([0, 2], [0, 2])]), { scored: 1, worse: 0, withinNse: 0 })
  assert.throws(() => profileFit([{ ...constant, samples: 0 }]))
  assert.throws(() => profileFit([{ ...constant, obsSum: 1e2 }]))
  assert.throws(() => profileFit([{ ...constant, sse: NaN }]))
})
