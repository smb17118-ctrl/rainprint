import type { Estimate } from './practices.ts'

type Prices = Pick<Estimate, 'capital' | 'maintenance'>
export const cases = ['Low', 'Middle', 'High'] as const
export const millionDollars = 1_000_000
/** Re-price the same work, never inflate the simulated benefit to fit a budget.
 * Annual costs remain separate. This is a physical quantity per capital
 * dollar and has no damage assumptions, event probabilities or discounting. */
export function pricesFor(volume: number, cost: Prices) {
  if (!Number.isFinite(volume)) throw Error('Invalid change in exposure')
  return cases.map((name, i) => {
    const capital = cost.capital[i]
    const annual = cost.maintenance[i]
    if (!Number.isFinite(capital) || capital <= 0 || !Number.isFinite(annual) || annual < 0)
      throw Error('Invalid planning price')
    return { name, capital, annual, perMillion: (volume * millionDollars) / capital }
  })
}
export function priceCases(surface: number, sewer: number, a: Prices, b: Prices) {
  const left = pricesFor(surface, a)
  const right = pricesFor(sewer, b)
  const pair = cases.map((name, i) => ({ name, surface: left[i], sewer: right[i] }))
  // Both improvements are needed for a positive finite crossover ratio.
  const ratio = surface > 0 && sewer > 0 ? surface / sewer : null
  return { pair, ratio }
}
