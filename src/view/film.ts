/** Type-only description of the local cinematic build. Production strips
 * the clock entirely. All interactions go through the visible application. */
export type FrameCommand = {
  ms: number
  waterMs?: number
  minute?: number
  angle?: number
  pitch?: number
  zoom?: number
  east?: number
  south?: number
  split?: number
  project?: [number, number]
}
export type FilmClock = (frame: FrameCommand) => {
  minute: number
  x: number
  y: number
  w: number
  h: number
  bearing: number
  pitch: number
  east: number
  south: number
  zoom: number
  sensor: { x: number; y: number }
  sample?: { minute: number; target: { x: number; y: number } }
}
declare global {
  interface Window {
    rainprintFrame?: FilmClock
  }
}
