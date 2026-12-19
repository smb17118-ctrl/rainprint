/** Descriptive differences at matched circles. The archive selects a
 * radius based on sampled counts so these are not confidence bounds. */
export function surfaceRanks(counts: readonly number[]) {
  if (counts.length !== 3 || counts.some((n) => !Number.isSafeInteger(n) || n < 0))
    throw Error('Expected three non-negative tag counts')
  const total = counts.reduce((a, b) => a + b, 0)
  if (!total) return null
  const order = [...counts].sort((a, b) => b - a)
  const leaders = counts.flatMap((v, i) => (v === order[0] ? [i] : []))
  return { leaders, total, margin: order[0] - order[1], portions: counts.map((x) => x / total) }
}
export function checkShares(sample: readonly number[], all: readonly number[]) {
  const subset = surfaceRanks(sample),
    full = surfaceRanks(all)
  if (sample.some((x, i) => x > all[i])) throw Error('Sample exceeds full count in the same circle')
  if (!subset || !full) return null
  const same = subset.leaders.some((i) => full.leaders.includes(i))
  const tie = subset.leaders.length > 1 || full.leaders.length > 1
  const gap = Math.max(...subset.portions.map((x, i) => Math.abs(x - full.portions[i])))
  return { subset, full, disjoint: !same, tie, gap }
}
