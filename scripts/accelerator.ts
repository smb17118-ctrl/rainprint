/** Optional vectorized implementation of the two hot loops of the same
 * Float64 reference. No browser imports this adapter. */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { openEdges } from '../src/model/flow.ts'
import { Particles } from '../src/model/particles.ts'
import type { State, Hooks } from '../src/model/simulate.ts'

export function nativeDriver(shortRow = false): Hooks {
  if (process.arch !== 'x64') throw new Error('AVX2 batch accelerator requires x86-64')
  const koffi: typeof import('koffi') = createRequire(import.meta.url)('koffi')
  const ext = process.platform === 'win32' ? 'dll' : process.platform === 'darwin' ? 'dylib' : 'so'
  const lib = koffi.load(resolve('.cache/native/' + (shortRow ? 'planning' : 'sweep') + '.' + ext))
  const sources = lib.func('sources', 'void', ['int', 'double', 'double', ...Array(11).fill('void *')])
  const sweep = lib.func('sweep', 'int', [
    'int',
    'int',
    'double',
    'double',
    'double',
    ...Array(9).fill('void *'),
  ])
  const ledger = new Float64Array(4)
  let move: ReturnType<typeof particleDriver> | undefined
  let pre = new Float64Array(0)
  const step = (state: State, dt: number, rate: number) => {
    const { mesh, flow, losses } = state
    const { nx, ny, dx, n, z, h, hu, hv, peak, size } = flow
    const tags =
      flow.observer instanceof Particles && flow.observer === losses.observer ? flow.observer : null
    if (
      (!shortRow && nx % 4) ||
      nx > 1024 ||
      size % 4 ||
      (!tags && (flow.observer || losses.observer))
    ) {
      flow.step(dt, rate)
      return
    }
    const area = dx * dx
    flow.rainVolume += rate * dt * size * area
    sources(
      size,
      dt,
      rate,
      h,
      hu,
      hv,
      losses.water,
      mesh.cap,
      mesh.intake,
      mesh.release,
      losses.direct,
      ledger,
      tags?.soil ?? null,
      tags?.sewer ?? null,
    )
    losses.infiltrated += ledger[0] * area
    losses.percolated += ledger[1] * area
    losses.sewer += ledger[2] * area
    if (losses.drainage) losses.sewer += losses.drainage.remove(flow, dt, tags ?? undefined)
    if (tags) {
      if (pre.length !== size) pre = new Float64Array(size)
      pre.set(h)
    }
    const status = sweep(
      nx,
      ny,
      dx,
      dt,
      dx * openEdges.slope,
      z,
      n,
      h,
      hu,
      hv,
      peak,
      ledger,
      tags ? flow.fx.mass : null,
      tags ? flow.fy.mass : null,
    )
    if (status || !Number.isFinite(ledger[0])) throw new Error('Native transport error ' + status)
    if (tags) {
      move ??= particleDriver()
      move(tags, nx, pre, flow.fx.mass, flow.fy.mass, dt / dx)
    }
    flow.waveSpeed = ledger[0]
    flow.outflow += ledger[1]
    flow.eastRate = ledger[2]
    flow.clip += ledger[3]
    flow.seconds += dt
    flow.steps++
  }
  return { step }
}

/** Native positions must exactly agree for identical incoming fluxes and RNG state. */
export function particleDriver() {
  const koffi: typeof import('koffi') = createRequire(import.meta.url)('koffi')
  const ext = process.platform === 'win32' ? 'dll' : process.platform === 'darwin' ? 'dylib' : 'so'
  const lib = koffi.load(resolve('.cache/native/tags.' + ext))
  const native = lib.func('move_tags', 'int', [
    'int',
    'int',
    'int',
    'double',
    ...Array(8).fill('void *'),
  ])
  const state = new Uint32Array(1)
  return (
    p: Particles,
    nx: number,
    h: Float64Array,
    fx: Float64Array,
    fy: Float64Array,
    scale: number,
  ) => {
    if (!p.count) return
    state[0] = p.seed
    const kept = native(
      nx,
      p.size,
      p.count,
      scale,
      state,
      p.positions,
      p.active,
      h,
      fx,
      fy,
      p.soil,
      p.sewer,
    )
    if (kept < 0 || kept > p.count) throw new Error('Invalid particle address')
    p.count = kept
    p.seed = state[0]
    // The source loop initializes both withdrawal arrays on every call.
    p.dirty = false
  }
}
export function batchHooks(): Hooks {
  return process.env.RAINPRINT_NATIVE === '1' ? nativeDriver() : {}
}
