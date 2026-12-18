import { unpack } from './site.ts'
export type Frames = { time: number[]; length: number; nx: number; ny: number; values: Uint8Array }
export function readFrames(data: Uint8Array): Frames {
  const b = unpack(data)
  const header = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const format = header.getUint32(0, true)
  if (format !== 0x31504e52 && format !== 0x32504e52) throw new Error('Frame format')
  const nx = header.getUint16(4, true),
    ny = header.getUint16(6, true)
  const length = header.getUint16(8, true)
  const time = Array.from({ length }, (_, i) => header.getUint16(10 + i * 2, true))
  const values =
    format === 0x32504e52 && b === data ? b.slice(10 + length * 2) : b.subarray(10 + length * 2)
  if (values.length !== length * nx * ny) throw new Error('Truncated frames')
  // Lossless modulo-256 differences from the previous displayed frame.
  if (format === 0x32504e52)
    for (let i = nx * ny; i < values.length; i++) values[i] += values[i - nx * ny]
  return { nx, ny, length, time, values }
}
export function brackets(frames: Frames, minute: number) {
  let hi = 0
  while (hi < frames.length - 1 && frames.time[hi] < minute) hi++
  const lo = Math.max(0, hi - 1)
  const mix =
    hi === lo
      ? 0
      : Math.max(0, Math.min(1, (minute - frames.time[lo]) / (frames.time[hi] - frames.time[lo])))
  return { lo, hi, mix }
}
export function displayDepth(frames: Frames, minute: number, c: number) {
  const { lo, hi, mix } = brackets(frames, minute)
  const n = frames.nx * frames.ny
  return ((1 - mix) * frames.values[lo * n + c] + mix * frames.values[hi * n + c]) * 0.01
}
