import type { Storm } from './model/site.ts'
import type { Run } from './model/simulate.ts'
import type { Layer, Point, View } from './view/map.ts'
import type { LiveTrace } from './model/live-trace.ts'
import { traceAt, nearest, shadeBlocks, type TraceQuery } from './model/tracks.ts'
import { fetchTrace, calculateTrace, type Attribution } from './tracing.ts'
import { traceResult, traceHelp, traceTable, type Lens } from './view/trace.ts'
import type { Units } from './view/format.ts'
import { PathOverlay } from './view/paths.ts'
import { traceIds } from './data.ts'

type Controls = {
  state: () => { storm: Storm; run: Run; minute: number; k: number }
  refresh: (reset: boolean) => void
  setTime: (t: number) => void
  hint: (s: string) => void
  dialog: (title: string, body: string) => void
  position: () => void
  playStop: () => void
}

export class Explorer {
  readonly view: View
  readonly layer: Layer
  readonly u: Units
  readonly api: Controls
  private refs?: Attribution
  private requested?: { id: string; pending: Promise<Attribution> }
  private controller?: AbortController
  private handle = 0
  private mark = ''
  private screen: PathOverlay
  private animation = false
  private fresh?: LiveTrace
  private progress?: number
  q?: TraceQuery
  lens: Lens = 'point'
  constructor(view: View, layer: Layer, u: Units, api: Controls) {
    this.view = view
    this.layer = layer
    this.u = u
    this.api = api
    this.screen = new PathOverlay(document.getElementById('origins') as HTMLCanvasElement)
  }
  get indexed() {
    return traceIds().includes(this.api.state().storm.id)
  }
  get concentration() {
    return this.refs?.summary.storm === this.api.state().storm.id
      ? this.refs?.summary.footprint.half
      : null
  }
  get enabled() {
    return this.indexed || typeof Worker !== 'undefined'
  }
  get active() {
    return !!this.q || this.progress !== undefined
  }
  get label() {
    return this.lens === 'point' ? 'Origin share by block' : 'Source volume by block'
  }
  get useMotion() {
    return this.q && this.lens === 'point'
  }
  html() {
    if (this.q)
      return traceResult(
        this.api.state().storm,
        this.refs?.summary,
        this.q,
        this.lens,
        this.u,
        this.mark,
        this.fresh,
        this.progress,
      )
    return (
      '<div class="section"><h2>Tracing rain</h2><div id="trace-status" role="status">Tracing · ' +
      this.progress +
      '%</div><button id="leave-trace" class="secondary">Stop tracing</button></div>'
    )
  }
  async warm() {
    const {
      storm: { id },
    } = this.api.state()
    if (!traceIds().includes(id)) return
    if (this.refs?.summary.storm === id) return this.refs
    if (this.requested?.id === id) return this.requested.pending
    const pending = fetchTrace(id)
    this.requested = { pending, id }
    try {
      const result = await pending
      if (this.api.state().storm.id === id) this.refs = result
      return result
    } finally {
      if (this.requested?.pending === pending) this.requested = undefined
    }
  }
  preload() {
    if (this.refs?.summary.storm !== this.api.state().storm.id) this.refs = undefined
    void this.warm().catch(() => {})
  }
  private stop() {
    this.controller?.abort()
    this.controller = undefined
    this.progress = undefined
  }
  leave() {
    this.stop()
    this.handle++
    this.q = undefined
    this.fresh = undefined
    this.lens = 'point'
    this.layer.heat.fill(0)
    this.layer.revision++
    this.screen.draw(this.view, undefined, 0, false)
  }
  draw(now: number) {
    this.screen.draw(this.view, this.lens === 'point' ? this.q : undefined, now, this.animation)
    this.animation = false
  }
  private shade() {
    if (!this.q) return
    const items =
      this.lens === 'point'
        ? this.q.blocks.map((b) => ({ block: b.block, value: b.count }))
        : this.lens === 'blocks'
          ? this.refs!.summary.footprint.blocks.map((b) => ({ block: b.block, value: b.amount }))
          : []
    shadeBlocks(this.view.grid, items, this.layer.heat)
    this.layer.revision++
  }
  private frame(q: TraceQuery) {
    const a = q.target
    const max = this.view.w < 760 ? 1590 : 1880
    const zoom = Math.max(650, Math.min(max, (q.median ?? 250) * 2.75 + 275))
    const points = q.paths.map((p) => p.points[0])
    let x = a.x,
      y = a.y
    for (const p of points) {
      x += (Math.max(-zoom / 2, Math.min(zoom / 2, p.x - a.x)) * 0.55) / points.length
      y += (Math.max(-zoom / 2, Math.min(zoom / 2, p.y - a.y)) * 0.55) / points.length
    }
    this.view.focus(x, y, zoom)
  }
  private show(q: TraceQuery, reset = true) {
    this.q = q
    this.animation = reset
    this.lens = 'point'
    this.shade()
    if (reset) this.frame(q)
    this.api.refresh(reset)
  }
  async select(point?: Point) {
    this.api.playStop()
    const { storm, run, k, minute } = this.api.state()
    const target = point ?? this.view.grid.site.sensors[k]
    const t = point ? minute : (storm.observations[k]?.peakSec ?? run.peakMinute * 60) / 60
    this.stop()
    this.fresh = undefined
    const which = ++this.handle
    const message = setTimeout(() => {
      if (this.handle === which) this.api.hint('Opening rain paths…')
    }, 250)
    try {
      const a = await this.warm().catch(() => undefined)
      if (which !== this.handle) return
      this.mark = point ? 'Map selection' : this.view.grid.site.sensors[k].name
      clearTimeout(message)
      if (!a) {
        this.refs = undefined
        if (this.q) this.leave()
        await this.live(target, t)
        return
      }
      const q = traceAt(a.tracks, this.view.grid, t, target, a.summary.census)
      this.api.setTime(q.minute)
      this.show(q)
    } catch {
      if (which === this.handle) this.api.hint('Trace unavailable. Reconnect and try again.')
    } finally {
      clearTimeout(message)
    }
  }
  // Scrubbing updates the same search area. A new selection is required for
  // a fresh Worker replay once time changes.
  seek(t: number) {
    const pending = this.progress !== undefined
    this.stop()
    this.handle++
    if (!this.q) {
      if (pending) this.api.refresh(true)
      return
    }
    if (!this.refs) {
      this.leave()
      this.api.refresh(true)
      return
    }
    const tracks = this.refs.tracks
    if (
      this.lens === 'point' &&
      this.q.minute === tracks.times[nearest(tracks.times, t)] &&
      !this.fresh &&
      !pending
    )
      return
    this.fresh = undefined
    this.show(traceAt(tracks, this.view.grid, t, this.q.target, this.refs.summary.census), false)
  }
  private async live(point: Point, minute: number) {
    const { storm, run } = this.api.state()
    const ctrl = (this.controller = new AbortController())
    this.progress = 0
    this.api.refresh(false)
    try {
      const result = await calculateTrace(
        { grid: this.view.grid, storm, candidate: run.candidate, minute, point },
        (pct) => {
          if (ctrl !== this.controller) return
          this.progress = pct
          const status = document.getElementById('trace-status')
          if (status) status.textContent = 'Tracing · ' + pct + '%'
        },
        ctrl.signal,
      )
      if (ctrl !== this.controller) return
      this.stop()
      this.fresh = result
      this.api.setTime(minute)
      this.show(result.query)
    } catch {
      if (ctrl === this.controller) {
        this.stop()
        this.api.refresh(false)
        this.api.hint('Live trace stopped. Try a shorter time window.')
      }
    }
  }
  private locate(block: number) {
    const { grid } = this.view
    const { nx, dx } = grid.site
    let x = 0,
      y = 0,
      n = 0
    for (let i = 0; i < grid.block.length; i++)
      if (grid.block[i] === block) {
        x += ((i % nx) + 0.5) * dx
        y += (Math.floor(i / nx) + 0.5) * dx
        n++
      }
    if (!n) return
    this.view.focus(x / n, y / n, Math.max(390, Math.sqrt(n) * dx * 2.7))
    this.api.position()
    this.api.hint('Block ' + block + ' · Approximate center')
  }
  click(button: HTMLButtonElement) {
    if (button.id === 'start-trace') {
      void this.select()
      return
    }
    if (button.id === 'leave-trace') {
      this.leave()
      const { x, y } = this.view.grid.site.sensors[this.api.state().k]
      this.view.focus(x + 24, y + 14, this.view.w < 760 ? 365 : 620)
      this.api.refresh(true)
      document.getElementById('start-trace')?.focus({ preventScroll: true })
      return
    }
    const q = this.q
    if (!q) return
    if (button.id === 'source-table')
      this.api.dialog(
        this.lens === 'flow' ? 'From surface to fate' : 'Sources by block',
        traceTable(this.refs?.summary, q, this.lens, this.u, !!this.fresh),
      )
    if (button.id === 'how-trace') this.api.dialog('How tracing works', traceHelp(this.refs?.summary))
    if (button.dataset.block) {
      document.querySelector('dialog')?.close()
      this.locate(Number(button.dataset.block))
    }
    if (button.dataset.lens && this.refs) {
      this.stop()
      this.lens = button.dataset.lens as Lens
      if (this.lens === 'point') {
        this.api.setTime(q.minute)
        this.frame(q)
      } else {
        const { nx, ny, dx } = this.view.grid.site
        this.view.focus(
          nx * dx * 0.5,
          ny * dx * 0.485,
          Math.max(nx * dx * 1.2, ((ny * dx * this.view.width) / this.view.h) * 1.32),
        )
        this.api.setTime(
          this.lens === 'blocks' ? this.refs.summary.minute : this.api.state().storm.rain.length,
        )
      }
      this.shade()
      this.api.refresh(true)
      document
        .querySelector<HTMLElement>('[data-lens="' + this.lens + '"]')
        ?.focus({ preventScroll: true })
    }
    if (button.id === 'live-trace') {
      if (this.controller) {
        this.stop()
        this.api.refresh(false)
      } else if (this.fresh && this.refs) {
        this.fresh = undefined
        this.show(
          traceAt(this.refs.tracks, this.view.grid, q.minute, q.target, this.refs.summary.census),
        )
      } else void this.live(q.target, q.minute)
    }
  }
}
