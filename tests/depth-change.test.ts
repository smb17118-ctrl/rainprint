import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeInk, changeKey } from '../src/view/depth-change.ts'

test('The change legend filters small and missing differences between rounded estimates', () => {
  for (const h of [0, -2.99, 2.99, NaN, Infinity, -Infinity]) assert.equal(changeInk(h), null)
  assert.equal(changeInk(-3), changeKey.less[0])
  assert.equal(changeInk(3), changeKey.more[0])
  assert.equal(changeInk(3 - 1e-6), changeInk(3))
})
test('Less water is cyan and more water is orange. The scale saturates at its end colors', () => {
  for (const h of [3, 6, 11.99, 12, 35, 255]) {
    const less = changeInk(-h)!,
      more = changeInk(h)!
    assert.ok((less & 255) > less >> 16)
    assert.ok((more & 255) < more >> 16)
  }
  assert.equal(changeInk(-255), changeKey.less[1])
  assert.equal(changeInk(255), changeKey.more[1])
  assert.notEqual(changeInk(-8), changeKey.less[0])
  assert.notEqual(changeInk(8), changeKey.more[1])
})
