import type { TraceQuery } from '../model/tracks.ts'
import type { View, Point } from './map.ts'
import { clamp, elevation } from './map.ts'

type Track = { points: Point[]; distances: number[]; length: number }
function project(view: View, q: TraceQuery): Track[] {
  return q.paths
    .map((path) => {
      const points = path.points
        .map((p) => view.project(p.x, p.y, elevation(view.grid, p.x, p.y) + 1.5))
        .reverse()
      let length = 0
      const distances = points.map((p, i) => {
        if (i) length += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y)
        return length
      })
      return { points, distances, length }
    })
    .filter((t) => t.length > 2)
}

function locate(t: Track, distance: number) {
  const { points, distances } = t
  let lo = 1,
    hi = distances.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (distances[mid] < distance) lo = mid + 1
    else hi = mid
  }
  const a = points[lo - 1],
    b = points[lo]
  const f = clamp((distance - distances[lo - 1]) / (distances[lo] - distances[lo - 1] || 1), 0, 1)
  return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), i: lo }
}

/** Draw sampled tag positions in map space. The initial reveal runs back
 * toward the rain. The moving beads then follow the direction of water.
 * Their speed is illustrative and does not encode velocity. */
export class PathOverlay {
  private canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private last?: TraceQuery
  private begin = 0
  private camera = ''
  private lines: Track[] = []
  private cache: HTMLCanvasElement
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')!
    this.cache = document.createElement('canvas')
  }
  draw(view: View, query: TraceQuery | undefined, now: number, reset: boolean) {
    const canvas = this.canvas,
      g = this.g
    if (!query) {
      canvas.hidden = true
      this.last = undefined
      this.camera = ''
      return
    }
    canvas.hidden = false
    const dpr = Math.min(devicePixelRatio, 2)
    const signature = [
      view.w,
      view.h,
      view.x,
      view.y,
      view.cx,
      view.cy,
      view.zoom,
      view.angle,
      view.pitch,
      view.scale,
      dpr,
    ].join('|')
    const rebuild = this.last !== query || signature !== this.camera
    if (this.last !== query) {
      this.begin = reset ? now : now - 2000
      this.last = query
    }
    if (rebuild) {
      this.camera = signature
      this.lines = project(view, query)
      canvas.width = this.cache.width = Math.round(view.w * dpr)
      canvas.height = this.cache.height = Math.round(view.h * dpr)
      this.paint(this.cache.getContext('2d')!, 1, dpr)
    }
    const elapsed = now ? Math.max(0, now - this.begin) : 2000
    const pct = clamp(elapsed / 1450, 0, 1)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    if (pct < 1) this.paint(g, 1 - (1 - pct) ** 2, dpr)
    else g.drawImage(this.cache, 0, 0)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (now && pct === 1) {
      g.fillStyle = '#fff9dc'
      g.beginPath()
      this.lines.forEach((line, i) => {
        const p = locate(
          line,
          line.length * (1 - ((elapsed / (2800 + 127 * (i % 11)) + i * 0.618) % 1)),
        )
        g.moveTo(p.x + 1.8, p.y)
        g.arc(p.x, p.y, 1.8, 0, 2 * Math.PI)
      })
      g.fill()
    }
    const target = view.project(query.target.x, query.target.y)
    const r = query.radius * view.scale
    g.beginPath()
    g.ellipse(target.x, target.y, r, r * Math.sin(view.pitch), 0, 0, 2 * Math.PI)
    g.strokeStyle = '#fff9d6'
    g.fillStyle = '#ffb4412c'
    g.setLineDash([4, 4])
    g.lineWidth = 1.3
    g.fill()
    g.stroke()
    g.setLineDash([])
    g.strokeStyle = '#081621'
    g.fillStyle = '#ffbb48'
    g.lineWidth = 3
    g.beginPath()
    g.arc(target.x, target.y, 7, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    g.beginPath()
    g.arc(target.x, target.y, 11, 0, Math.PI * 2)
    g.strokeStyle = '#fff'
    g.lineWidth = 1.7
    g.stroke()
  }

  private paint(g: CanvasRenderingContext2D, f: number, dpr: number) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    const routes = new Path2D(),
      sources = new Path2D()
    for (const line of this.lines) {
      const { x, y, i } = locate(line, line.length * f)
      routes.moveTo(line.points[0].x, line.points[0].y)
      for (let k = 1; k < i; k++) routes.lineTo(line.points[k].x, line.points[k].y)
      routes.lineTo(x, y)
      sources.moveTo(x + 2.5, y)
      sources.arc(x, y, 2.5, 0, 2 * Math.PI)
    }
    g.lineWidth = 4.8
    g.strokeStyle = 'rgba(44,20,3,.62)'
    g.stroke(routes)
    g.lineWidth = 2.3
    g.strokeStyle = 'rgba(255,144,19,.97)'
    g.stroke(routes)
    g.lineWidth = 0.9
    g.strokeStyle = '#ffeb98'
    g.stroke(routes)
    g.fillStyle = '#ffcd60'
    g.lineWidth = 1.4
    g.strokeStyle = '#452808'
    g.stroke(sources)
    g.fill(sources)
  }
}
