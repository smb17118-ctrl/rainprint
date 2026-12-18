import { gzipSync } from 'node:zlib'
import { advanceSeed } from '../src/model/particles.ts'
import { trailMagic } from '../src/model/tracks.ts'

/** Unconditional probability sample without replacement, independent of travel
 * and fate. Omit records that are never on the surface at an output instant. */
export function selectPaths(total: number, sample: number) {
  let state = 0x4bd32a55
  const take = Math.min(sample, total)
  const selection = new Uint32Array(take)
  for (let id = 0, k = 0; k < take; id++) {
    state = advanceSeed(state)
    if (state / 4294967296 < (take - k) / (total - id)) selection[k++] = id
  }
  return selection
}

export function packTracks(
  nx: number,
  ny: number,
  times: number[],
  origins: Uint32Array,
  frames: Int32Array[],
) {
  if (frames.length !== times.length || frames.some((frame) => frame.length !== origins.length))
    throw new Error('Inconsistent trace frames')
  let count = 0,
    total = 0
  const size = origins.length
  const first = new Uint16Array(size),
    len = new Uint16Array(size)
  const head = 22 + 2 * times.length
  for (let i = 0; i < size; i++) {
    for (let k = 0; k < frames.length; k++) {
      if (frames[k][i] < 0) continue
      if (!len[i]) {
        first[i] = k
        count++
      }
      if (k !== first[i] + len[i]) throw new Error('Discontinuous surface tag')
      len[i]++
      total++
    }
  }
  const packed = Buffer.allocUnsafe(head + count * 10 + total * 4)
  packed.writeUInt32LE(trailMagic)
  packed.writeUInt16LE(nx, 4)
  packed.writeUInt16LE(ny, 6)
  packed.writeUInt16LE(times.length, 8)
  packed.writeUInt32LE(count, 10)
  packed.writeUInt32LE(total, 14)
  packed.writeUInt32LE(size, 18)
  times.forEach((t, k) => packed.writeUInt16LE(t, 22 + k * 2))
  let at = head
  for (let i = 0; i < size; i++) {
    if (!len[i]) continue
    at = packed.writeUInt16LE(first[i], at)
    at = packed.writeUInt16LE(len[i], at)
    at = packed.writeUIntLE(origins[i], at, 3)
    let c = frames[first[i]][i]
    at = packed.writeUIntLE(c, at, 3)
    for (let k = first[i] + 1; k < first[i] + len[i]; k++) {
      const p = frames[k][i]
      const x = (p % nx) - (c % nx),
        y = Math.floor(p / nx) - Math.floor(c / nx)
      if (x >= -7 && x <= 7 && y >= -7 && y <= 7) packed[at++] = x + 7 + 16 * (y + 7)
      else {
        packed[at++] = 255
        at = packed.writeUIntLE(p, at, 3)
      }
      c = p
    }
  }
  return gzipSync(packed.subarray(0, at), { level: 8 })
}
