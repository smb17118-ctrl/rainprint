import type { Rainprint } from './model/rainprint.ts'
import { readTracks, type Tracks } from './model/tracks.ts'
import type { LiveTrace, TrackRequest } from './model/live-trace.ts'
import { readPacked } from './model/site.ts'
import { getBytes } from './data.ts'

export type Attribution = { summary: Rainprint; tracks: Tracks }
export async function fetchTrace(id: string): Promise<Attribution> {
  const prefix = 'trace-' + id
  const [values, paths] = await Promise.all([
    getBytes(prefix + '-sources.gz'),
    getBytes(prefix + '.gz'),
  ])
  const summary = readPacked<Rainprint>(values)
  if (summary.storm !== id) throw new Error('Wrong origin data')
  return { summary, tracks: readTracks(paths) }
}

export function calculateTrace(
  request: TrackRequest,
  onProgress: (n: number) => void,
  signal: AbortSignal,
) {
  const worker = new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<LiveTrace>((resolve, reject) => {
    const close = () => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      close()
      reject(new DOMException('Stopped', 'AbortError'))
    }
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }) => {
      if (typeof data.percent === 'number') {
        onProgress(data.percent)
        return
      }
      close()
      if (data.error) reject(new Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = (e) => {
      close()
      reject(new Error(e.message))
    }
    worker.postMessage(request)
  })
}
