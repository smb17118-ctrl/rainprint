import { bit, groupCells, kinds, type Inventory, type Kind, type Plan } from './practices.ts'
import type { XY } from './tracks.ts'
export type Brush = Kind | 'erase' | 'pan'

export class Drawing {
  readonly inv: Inventory
  private ink: Uint8Array
  private last: XY | null = null
  private pending = new Map<number, number>()
  private history: Map<number, number>[] = []
  private sites = new Set<number>()
  brush: Brush = 'garden'
  radius = 12
  constructor(inv: Inventory) {
    this.inv = inv
    this.ink = new Uint8Array(inv.eligible.length)
  }
  get length() {
    return this.sites.size
  }
  get undoable() {
    return this.history.length > 0
  }
  get active() {
    return this.last !== null
  }
  plan(): Plan {
    const groups = kinds.map(() => [] as number[])
    for (const c of this.sites) groups[this.ink[c] - 1].push(c)
    return groups.flatMap((cells, k) => groupCells(this.inv.grid, kinds[k], cells))
  }
  private set(c: number, value: number) {
    if (value === this.ink[c]) return
    this.ink[c] = value
    if (value) this.sites.add(c)
    else this.sites.delete(c)
  }
  private edit(c: number, value: number) {
    if (value === this.ink[c]) return
    if (!this.pending.has(c)) this.pending.set(c, this.ink[c])
    this.set(c, value)
  }
  private dot(point: XY, out: Uint8Array) {
    if (this.brush === 'pan') return
    const { nx, ny, dx } = this.inv.grid.site
    const value = this.brush === 'erase' ? 0 : kinds.indexOf(this.brush) + 1
    const mask = this.brush === 'erase' ? 0 : bit(this.brush)
    const { x, y } = point,
      r = this.radius
    for (
      let j = Math.max(0, Math.floor((y - r) / dx));
      j <= Math.min(ny - 1, Math.floor((y + r) / dx));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((x - r) / dx));
        i <= Math.min(nx - 1, Math.floor((x + r) / dx));
        i++
      ) {
        const c = j * nx + i
        if (value && !(this.inv.eligible[c] & mask)) continue
        if (((i + 0.5) * dx - x) ** 2 + ((j + 0.5) * dx - y) ** 2 > r * r) continue
        this.edit(c, value)
        out[c] = value ? 255 : 0
      }
  }
  move(point: XY, out: Uint8Array) {
    const { dx } = this.inv.grid.site
    const a = this.last ?? point
    const n = Math.max(1, Math.ceil(Math.hypot(a.x - point.x, a.y - point.y) / dx))
    for (let i = 1; i <= n; i++)
      this.dot({ x: a.x + ((point.x - a.x) * i) / n, y: a.y + ((point.y - a.y) * i) / n }, out)
    this.last = point
  }
  finish() {
    const count = this.pending.size
    if (count) {
      this.history.push(this.pending)
      if (this.history.length > 48) this.history.shift()
      this.pending = new Map()
    }
    this.last = null
    return count
  }
  undo() {
    const last = this.history.pop()
    if (last) for (const [cell, value] of last) this.set(cell, value)
  }
  clear() {
    for (const c of this.sites) this.edit(c, 0)
    this.finish()
  }
  render(out: Uint8Array) {
    if (this.brush === 'pan' || this.brush === 'erase') out.fill(0)
    else {
      const mask = bit(this.brush)
      for (let i = 0; i < out.length; i++) out[i] = this.inv.eligible[i] & mask ? 70 : 0
    }
    for (const c of this.sites) out[c] = 255
  }
}
