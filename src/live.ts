import type { Grid, Footprint, Storm } from './model/site.ts'
import type { Candidate, Treatment } from './model/hydrology.ts'
import type { Frames } from './model/frames.ts'
import type { Score } from './model/metrics.ts'
import type { Minute } from './model/simulate.ts'
import type { Impact } from './model/impact.ts'

export type Trial = {
  grid: Grid
  buildings: Footprint[]
  storm: Storm
  candidate: Candidate
  factor: number
  edits: Treatment[]
  gpu: boolean
}
export type TrialResult = {
  mode: 'GPU' | 'Worker'
  dx: number
  steps: number
  kpi: Score
  impact: Impact
  deepest: number[]
  frames: Frames
  series: Minute[]
}
export type TrialMessage = { done: TrialResult } | { percent: number } | { error: string }

export function evaluate(trial: Trial, progress: (percent: number) => void, signal: AbortSignal) {
  const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<TrialResult>((resolve, reject) => {
    const stop = () => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      stop()
      reject(new DOMException('Stopped', 'AbortError'))
    }
    signal.addEventListener('abort', abort)
    if (signal.aborted) return abort()
    worker.onmessage = (event: MessageEvent<TrialMessage>) => {
      const msg = event.data
      if ('percent' in msg) {
        progress(msg.percent)
        return
      }
      stop()
      if ('error' in msg) reject(new Error(msg.error))
      else resolve(msg.done)
    }
    worker.onerror = (event) => {
      stop()
      reject(new Error(event.message))
    }
    worker.postMessage(trial)
  })
}
