import { replayTrace, type TrackRequest } from './model/live-trace.ts'

self.onmessage = (e: MessageEvent<TrackRequest>) => {
  try {
    const result = replayTrace(e.data, (percent) => self.postMessage({ percent }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
