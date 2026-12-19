import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFrames } from '../src/model/frames.ts'
import { expandSparse, sparseBytes } from '../src/model/sparse.ts'
import { packFrames } from '../scripts/reference.ts'

test('Dry runs, signed centimetre changes, every literal and byte wrap are lossless', () => {
  const a = new Uint8Array(4096)
  for (let i = 0; i < 256; i++) a[223 + i] = i
  a[478 + 224] = 240
  a[478 + 224 + 223] = 16
  a[478 + 224 + 223 + 225] = 17
  a[4095] = 255
  const cells = new Map([
    [0, new Uint8Array(4096)],
    [21, a],
    [23, new Uint8Array(4096)],
  ])
  const source = packFrames(64, 64, cells)
  const flat = gunzipSync(source)
  const offset = 16
  const compact = sparseBytes(flat, offset)
  assert(compact.length < flat.length / 10)
  assert.deepEqual(readFrames(gzipSync(compact)), readFrames(source))
  const copy = compact.slice()
  assert.deepEqual(readFrames(compact), readFrames(source))
  assert.deepEqual(copy, compact)
  assert.equal(flat.subarray(0, 4).toString(), 'RNP1')
})

test('Sparse indicators cannot silently truncate, overrun, or claim a giant grid', () => {
  assert.throws(() => expandSparse(Uint8Array.of(0), 1), /Missing/)
  assert.throws(() => expandSparse(Uint8Array.of(33), 2), /length/)
  assert.throws(() => expandSparse(Uint8Array.of(255), 222), /length/)
  assert.throws(() => expandSparse(Uint8Array.of(255), 2 ** 31), /size/)
  const header = Buffer.from('RNS9XXXXXXXX')
  assert.throws(() => readFrames(header), /Frame format/)
  const corrupt = Buffer.alloc(12)
  corrupt.write('RNS2')
  corrupt.writeUInt16LE(2, 8)
  assert.throws(() => readFrames(corrupt), /Truncated/)
})
