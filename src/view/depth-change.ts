/** The change map compares the two interpolated, rounded surface fields.
 * This is a display filter. Counts and costs always use the full simulation.
 * Blue / orange remains distinguishable with common red-green deficiencies. */
export const changeKey = {
  thresholdCm: 3,
  fullCm: 12,
  less: [0x28c7d7, 0xc4fcff],
  more: [0xee7951, 0xffdd82],
}
const channel = (n: number, bits: number) => (n >> bits) & 255
export function changeInk(deltaCm: number) {
  const m = Math.abs(deltaCm)
  if (m + 1e-5 < changeKey.thresholdCm || !Number.isFinite(m)) return null
  const [a, b] = deltaCm < 0 ? changeKey.less : changeKey.more
  const t = Math.max(
    0,
    Math.min(1, (m - changeKey.thresholdCm) / (changeKey.fullCm - changeKey.thresholdCm)),
  )
  const blend = (i: number) => Math.round(channel(a, i) * (1 - t) + channel(b, i) * t)
  return (blend(16) << 16) + (blend(8) << 8) + blend(0)
}
