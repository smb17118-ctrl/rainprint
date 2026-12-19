import { unpack } from './site.ts'
import { expandSparse } from './sparse.ts'
export type Frames = { time: number[]; length: number; nx: number; ny: number; values: Uint8Array }
export function readFrames(data: Uint8Array, base?: Frames, takeOwnership = false): Frames {
  const b = unpack(data)
  const header = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length < 10 || !/^RN[PS][1-4]$/.test(String.fromCharCode(...b.subarray(0, 4))))
    throw new Error('Frame format')
  const sparse = b[2] === 83
  const format = b[3] - 48
  const nx = header.getUint16(4, true),
    ny = header.getUint16(6, true)
  const length = header.getUint16(8, true)
  const offset = 10 + length * 2
  if (offset > b.length) throw new Error('Truncated frame times')
  const time = Array.from({ length }, (_, i) => header.getUint16(10 + i * 2, true))
  const values = sparse
    ? expandSparse(b.subarray(offset), length * nx * ny)
    : format !== 1 && b === data && !takeOwnership
      ? b.slice(offset)
      : b.subarray(offset)
  if (values.length !== length * nx * ny) throw new Error('Truncated frames')
  // Lossless modulo-256 differences from the previous displayed frame.
  if (format === 2 || format === 4)
    for (let i = nx * ny; i < values.length; i++) values[i] += values[i - nx * ny]
  const frames = { nx, ny, length, time, values }
  if (!length || !nx || !ny || time.some((t, i) => i > 0 && t <= time[i - 1]))
    throw new Error('Invalid frame times')
  if (format === 3 || format === 4) {
    if (!base) throw new Error('Missing baseline for paired replay')
    combine(frames, base, 1)
  }
  return frames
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

/** Lossless residuals of plan centimetres against a known baseline. The
 * predictor interpolates only when the two peak minutes do not coincide.
 * The original plan values are recovered at every encoded time. */
export function combine(plan: Frames, base: Frames, direction: 1 | -1) {
  const { nx, ny, time, values } = plan
  if (nx !== base.nx || ny !== base.ny || time[0] !== base.time[0] || time.at(-1) !== base.time.at(-1))
    throw new Error('Incompatible paired replays')
  const n = nx * ny
  const x = base.values
  for (const [i, m] of time.entries()) {
    const { lo, hi } = brackets(base, m)
    const top = hi * n,
      low = lo * n,
      index = i * n
    if (base.time[hi] === m) {
      for (let c = 0; c < n; c++) values[index + c] += direction * x[top + c]
    } else {
      const a = m - base.time[lo],
        b = base.time[hi] - m,
        total = a + b
      for (let c = 0; c < n; c++)
        values[index + c] += direction * Math.round((a * x[top + c] + b * x[low + c]) / total)
    }
  }
}
