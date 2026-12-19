import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkLoop, queryFile, reproduceClick } from '../scripts/loop-proof.ts'
import { json } from '../scripts/local-site.ts'

test('the README loop reproduces a sample in the real May path archive', () => {
  checkLoop()
  const { click, counts, sampledTags, radiusM } = json<ReturnType<typeof reproduceClick>>(queryFile)
  assert.equal(
    counts.reduce((a, b) => a + b, 0),
    sampledTags,
  )
  assert(radiusM > 0)
  assert.throws(() => reproduceClick({ ...click, labels: ['0%', '0%', '0%'] }, 'docs/media/trace.gif'))
  assert.throws(() => reproduceClick({ ...click, target: { x: -1, y: 0 } }, 'docs/media/trace.gif'))
})
