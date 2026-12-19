import type { Grid, Footprint, RoadLabel } from '../model/site.ts'
import type { Frames } from '../model/frames.ts'
import { brackets } from '../model/frames.ts'
import { changeInk } from './depth-change.ts'

export type Point = { x: number; y: number }
export type Layer = {
  frames: Frames
  minute: number
  after: Frames | null
  split: number
  difference: boolean
  time: number
  rain: number
  heat: Uint8Array
  edits: Uint8Array
  revision: number
}
export type MapAssets = { grid: Grid; buildings: Footprint[]; streets: RoadLabel[] }
export type Painter = {
  render: (view: View, layer: Layer) => void
  resize: (w: number, h: number) => void
  dispose: () => void
}
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
export function elevation(grid: Grid, x: number, y: number) {
  const { nx, ny, dx } = grid.site
  return (
    grid.ground[clamp(Math.floor(y / dx), 0, ny - 1) * nx + clamp(Math.floor(x / dx), 0, nx - 1)] / 1000
  )
}
export function cellAt(grid: Grid, { x, y }: Point) {
  const { nx, ny, dx } = grid.site
  return clamp(Math.floor(y / dx), 0, ny - 1) * nx + clamp(Math.floor(x / dx), 0, nx - 1)
}
export function centerOf(grid: Grid, cell: number) {
  const { nx, dx } = grid.site
  return { x: ((cell % nx) + 0.5) * dx, y: (Math.floor(cell / nx) + 0.5) * dx }
}

export class View {
  grid: Grid
  w = 1
  h = 1
  cx = 0
  cy = 0
  x = 0
  y = 0
  base = 0
  zoom = 1
  angle = -0.405
  pitch = 0.77
  flat = false
  width = 1
  constructor(grid: Grid) {
    this.grid = grid
  }
  get scale() {
    return this.width / this.zoom
  }
  layout(w: number, h: number, cx: number, cy: number, usable: number) {
    this.w = w
    this.h = h
    this.cx = cx
    this.cy = cy
    this.width = usable
  }
  focus(x: number, y: number, meters: number) {
    this.x = x
    this.y = y
    this.zoom = meters
    this.base = elevation(this.grid, x, y)
  }
  project(x: number, y: number, z = elevation(this.grid, x, y)): Point {
    const a = Math.cos(this.angle),
      b = Math.sin(this.angle)
    const u = (x - this.x) * a - (y - this.y) * b
    const v =
      ((x - this.x) * b + (y - this.y) * a) * Math.sin(this.pitch) -
      (z - this.base) * Math.cos(this.pitch)
    return { x: this.cx + u * this.scale, y: this.cy + v * this.scale }
  }
  screenToWorld(x: number, y: number) {
    const a = Math.cos(this.angle),
      b = Math.sin(this.angle),
      u = (x - this.cx) / this.scale
    let z = this.base
    let result = { x: 0, y: 0 }
    for (let j = 0; j < 3; j++) {
      const v =
        ((y - this.cy) / this.scale + (z - this.base) * Math.cos(this.pitch)) / Math.sin(this.pitch)
      result = { x: this.x + u * a + v * b, y: this.y - u * b + v * a }
      z = elevation(this.grid, result.x, result.y)
    }
    return result
  }
  pan(x: number, y: number) {
    const u = x / this.scale,
      v = y / this.scale / Math.sin(this.pitch)
    this.x = clamp(
      this.x - u * Math.cos(this.angle) - v * Math.sin(this.angle),
      70,
      this.grid.site.nx * this.grid.site.dx - 70,
    )
    this.y = clamp(
      this.y + u * Math.sin(this.angle) - v * Math.cos(this.angle),
      70,
      this.grid.site.ny * this.grid.site.dx - 70,
    )
  }
  magnify(ratio: number, x = this.cx, y = this.cy) {
    const z = clamp(this.zoom * ratio, 185, 5600)
    const k = 1 - z / this.zoom
    this.pan((this.cx - x) * k, (this.cy - y) * k)
    this.zoom = z
  }
}

// CPU map uses exactly the same registered frames and block geometry.
function fallback(canvas: HTMLCanvasElement, asset: MapAssets): Painter {
  const g = canvas.getContext('2d', { alpha: false })!
  const grid = asset.grid,
    { nx, ny, dx } = grid.site
  const tmp = document.createElement('canvas')
  tmp.width = nx
  tmp.height = ny
  const b = tmp.getContext('2d')!,
    image = b.createImageData(nx, ny)
  const css = ['#263942', '#bec9ce', '#16232e', '#35424b', '#273f3c', '#44515b']
  const palette = css.map((s) => parseInt(s.slice(1), 16))
  let key = ''
  return {
    resize(w, h) {
      canvas.width = w
      canvas.height = h
      key = ''
    },
    render(v, l) {
      const signature = [
        l.revision,
        l.minute.toFixed(1),
        l.split,
        l.difference,
        v.x,
        v.y,
        v.zoom,
        v.angle,
      ].join('|')
      if (signature === key) return
      key = signature
      const { lo, hi, mix } = brackets(l.frames, l.minute)
      const after = l.after ? brackets(l.after, l.minute) : null
      const f = nx / l.frames.nx
      for (let c = 0; c < nx * ny; c++) {
        const x = c % nx,
          y = Math.floor(c / nx)
        const useAfter = l.after && (l.difference || v.project(x * dx, y * dx).x > l.split * v.w)
        const frames = useAfter ? l.after! : l.frames
        const factor = useAfter ? nx / frames.nx : f
        const a = useAfter ? after! : { lo, hi, mix }
        const off = Math.floor(x / factor) + Math.floor(y / factor) * frames.nx
        const size = frames.nx * frames.ny
        const h =
          frames.values[a.lo * size + off] * (1 - a.mix) + frames.values[a.hi * size + off] * a.mix
        let col = palette[grid.cover[c]]
        if (h >= 2 && grid.cover[c] !== 1)
          col = h < 10 ? 0x1669b2 : h < 30 ? 0x08a4fa : h < 60 ? 0x41d8ff : 0x9debff
        if (l.difference && grid.cover[c] !== 1) {
          const base = l.frames,
            length = base.nx * base.ny
          const cell = Math.floor(x / f) + Math.floor(y / f) * base.nx
          const existing =
            base.values[lo * length + cell] * (1 - mix) + base.values[hi * length + cell] * mix
          col =
            changeInk(h - existing) ?? (Math.max(h, existing) >= 2 ? 0x162939 : palette[grid.cover[c]])
        }
        if (l.heat[c]) {
          const t = l.heat[c] / 290
          const blend = (shift: number, color: number) =>
            Math.round(((col >> shift) & 255) * (1 - t) + color * t)
          col = (blend(16, 255) << 16) + (blend(8, 149) << 8) + blend(0, 35)
        }
        if (!l.difference && l.edits[c] && (!l.after || useAfter))
          col = l.edits[c] > 128 ? 0x49f396 : 0x478978
        image.data[4 * c] = col >> 16
        image.data[4 * c + 1] = (col >> 8) & 255
        image.data[4 * c + 2] = col & 255
        image.data[4 * c + 3] = 255
      }
      b.putImageData(image, 0, 0)
      g.fillStyle = '#08151d'
      g.fillRect(0, 0, v.w, v.h)
      g.save()
      g.translate(v.cx, v.cy)
      g.scale(v.scale, v.scale)
      g.rotate(v.angle)
      g.translate(-v.x, -v.y)
      g.imageSmoothingEnabled = false
      g.drawImage(tmp, 0, 0, nx * dx, ny * dx)
      g.fillStyle = '#bec9ce'
      for (const item of asset.buildings) {
        const p = item[5]
        const top = v.project(p[0] / 4, p[1] / 4)
        if (top.x < -70 || top.y < -70 || top.x > v.w + 70 || top.y > v.h + 70) continue
        if (
          (!l.difference &&
            (!l.after || top.x > l.split * v.w) &&
            l.edits[cellAt(grid, { x: p[0] / 4, y: p[1] / 4 })]) ||
          l.heat[cellAt(grid, { x: p[0] / 4, y: p[1] / 4 })]
        )
          continue
        g.beginPath()
        for (let k = 0; k < p.length; k += 2) g.lineTo(p[k] / 4, p[k + 1] / 4)
        g.closePath()
        g.fill()
      }
      g.restore()
    },
    dispose() {
      key = ''
    },
  }
}

export function startRenderer(canvas: HTMLCanvasElement, forceFlat: boolean) {
  if (forceFlat) return null
  try {
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    if (!context) return null
    return {
      context,
      float: !!context.getExtension('EXT_color_buffer_float'),
      // The module can reject before the independent terrain fetch finishes.
      module: import('./scene.ts').catch(() => null),
    }
  } catch {
    return null
  }
}

/** A WebGL canvas cannot acquire a 2D context, even after a loss.
 * Preserve the focus target and position in the stacking order. */
export function topDown(canvas: HTMLCanvasElement, assets: MapAssets, view: View, replace: boolean) {
  if (replace) {
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement
    fresh.removeAttribute('data-engine')
    canvas.replaceWith(fresh)
    canvas = fresh
  }
  view.pitch = Math.PI / 2
  view.flat = true
  return { canvas, painter: fallback(canvas, assets), mode: 'flat' as const }
}

export async function paintMap(
  canvas: HTMLCanvasElement,
  assets: MapAssets,
  view: View,
  boot: ReturnType<typeof startRenderer>,
) {
  if (boot) {
    const scene = await boot.module
    if (scene && !boot.context.isContextLost()) {
      try {
        return {
          canvas,
          painter: scene.createScene(canvas, assets, boot.context),
          mode: boot.float ? ('gpu' as const) : ('worker' as const),
        }
      } catch (error) {
        console.warn('WebGL could not start. Using the overhead map.', error)
      }
    }
  }
  return topDown(canvas, assets, view, !!boot)
}

export function bindCamera(
  canvas: HTMLCanvasElement,
  view: View,
  update: () => void,
  select: (p: Point) => void,
  brush?: { begin: (p: Point) => boolean; move: (p: Point) => void; end: () => void },
) {
  let stroke: number | undefined
  const pts = new Map<number, Point>()
  let moved = 0,
    dist = 0
  const point = (e: PointerEvent | WheelEvent) => {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const p = point(e)
      view.magnify(Math.exp(clamp(e.deltaY, -150, 150) * 0.0018), p.x, p.y)
      update()
    },
    { passive: false },
  )
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    pts.set(e.pointerId, point(e))
    if (pts.size === 1) {
      moved = 0
      const p = point(e)
      if (e.button === 0 && !e.shiftKey && brush?.begin(view.screenToWorld(p.x, p.y)))
        stroke = e.pointerId
    } else if (stroke !== undefined) {
      brush!.end()
      stroke = undefined
    }
    if (pts.size === 2) {
      const [a, b] = pts.values()
      dist = Math.hypot(a.x - b.x, a.y - b.y)
      moved = 100
    }
  })
  canvas.addEventListener('pointermove', (e) => {
    const old = pts.get(e.pointerId)
    if (!old) return
    const p = point(e)
    if (stroke === e.pointerId) {
      brush!.move(view.screenToWorld(p.x, p.y))
      return
    }
    const x = p.x - old.x,
      y = p.y - old.y
    moved += Math.hypot(x, y)
    pts.set(e.pointerId, p)
    if (pts.size === 2) {
      const [a, b] = pts.values()
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (d > 0 && dist > 0) view.magnify(dist / d, (a.x + b.x) / 2, (a.y + b.y) / 2)
      dist = d
    } else if (e.buttons & 2 || e.shiftKey) {
      view.angle += x * 0.005
      if (!view.flat) view.pitch = clamp(view.pitch + y * 0.004, 0.46, 1.54)
    } else if (moved > 4) view.pan(x, y)
    update()
  })
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId === stroke) {
      brush!.end()
      stroke = undefined
    } else if (pts.size === 1 && moved < 6 && e.button === 0) {
      const p = point(e)
      select(view.screenToWorld(p.x, p.y))
    }
    pts.delete(e.pointerId)
  })
  const cancel = (e: PointerEvent) => {
    if (stroke === e.pointerId) {
      brush!.end()
      stroke = undefined
    }
    pts.delete(e.pointerId)
  }
  canvas.addEventListener('pointercancel', cancel)
  canvas.addEventListener('lostpointercapture', cancel)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.onkeydown = (e) => {
    switch (e.key) {
      case 'ArrowUp':
        view.pan(0, 60)
        break
      case 'ArrowDown':
        view.pan(0, -60)
        break
      case 'ArrowLeft':
        view.pan(60, 0)
        break
      case 'ArrowRight':
        view.pan(-60, 0)
        break
      case '+':
      case '=':
        view.magnify(0.75)
        break
      case '-':
        view.magnify(1.333)
        break
      case 'Enter':
        select({ x: view.x, y: view.y })
        break
      default:
        return
    }
    e.preventDefault()
    update()
  }
}
