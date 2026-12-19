import type { ExposureWindow } from './window-exposure.ts'
import type { Run } from './simulate.ts'
import type { Impact } from './impact.ts'
import type { Key } from './portfolios.ts'

export type ScenarioMetrics = Pick<
  Run,
  'storm' | 'dx' | 'steps' | 'kpi' | 'peakMinute' | 'floodMinute' | 'deepest' | 'budget'
> & {
  impact: Impact
  window: ExposureWindow
  plan: Key | 'base'
  dataHash: string
  mapHash: string
  size: number
  frames: number
}
export type Suite = { stormIds: string[]; models: ScenarioMetrics[]; complete: boolean }
