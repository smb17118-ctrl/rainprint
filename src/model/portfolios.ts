import type { Step, Ranking } from './optimize.ts'
import type { Plan, Estimate } from './practices.ts'

export type Key = 'starter' | 'showcase' | 'grey'
export type Alternative = {
  id: Key
  label: string
  plan: Plan
  cost: Estimate
  harmful: number
  steps: Step[]
}
export type PortfolioFile = {
  storm: string
  dx: number
  baseline: number
  options: Alternative[]
  shortlist: Ranking
}
export type ComparisonSet = {
  mean: number
  median: number
  best: number
  worst: number
  target: number
  count: number
  beaten: number
  ties: number
  meanImprovement: number
  fraction: number | null
}
export const optionNames: Record<Key, string> = {
  starter: 'Starter portfolio',
  showcase: 'Surface & roof plan',
  grey: 'Sewer upgrade',
}
export const keys = Object.keys(optionNames) as Key[]
