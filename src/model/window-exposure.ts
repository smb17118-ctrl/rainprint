/** The primary score is the drop between two maxima, which can occur at
 * different times. These separate diagnostics keep a common clock. */
export type ExposureWindow = {
  minutes: number
  volumeHours: number
  endVolume: number
  atBasePeak: number
  atPlanPeak: number
  largestIncrease: number
  increaseMinute: number | null
}
type Sample = { harmful: number }

export function exposureWindow(base: readonly Sample[], run: readonly Sample[]): ExposureWindow {
  if (run.length < 2 || run.length !== base.length) throw Error('Exposure windows must match')
  let volumeMinutes = 0,
    largestIncrease = 0,
    increaseMinute: number | null = null,
    b = 0,
    p = 0
  for (let i = 0; i < run.length; i++) {
    const x = base[i].harmful,
      y = run[i].harmful
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0)
      throw Error('Invalid deep-water volume')
    if (i) volumeMinutes += (run[i - 1].harmful + y) / 2
    if (x > base[b].harmful) b = i
    if (y > run[p].harmful) p = i
    if (y - x > largestIncrease) {
      largestIncrease = y - x
      increaseMinute = i
    }
  }
  return {
    minutes: run.length - 1,
    volumeHours: volumeMinutes / 60,
    endVolume: run.at(-1)!.harmful,
    atBasePeak: base[b].harmful - run[b].harmful,
    atPlanPeak: base[p].harmful - run[p].harmful,
    largestIncrease,
    increaseMinute,
  }
}
