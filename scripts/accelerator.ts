/** Optional vectorized implementation of the two hot loops of the same
 * Float64 reference. No browser imports this adapter. */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { openEdges } from '../src/model/flow.ts'
import type { State, Hooks } from '../src/model/simulate.ts'

export function nativeDriver(): Hooks {
  if (process.arch !== 'x64') throw new Error('AVX2 batch accelerator requires x86-64')
  const koffi: typeof import('koffi') = createRequire(import.meta.url)('koffi')
  const ext = process.platform === 'win32' ? 'dll' : process.platform === 'darwin' ? 'dylib' : 'so'
  const lib = koffi.load(resolve('.cache/native/sweep.' + ext))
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
  const step = (state: State, dt: number, rate: number) => {
    const { mesh, flow, losses } = state
    const { nx, ny, dx, n, z, h, hu, hv, peak, size } = flow
    if (nx % 4 || nx > 1024 || size % 4 || flow.observer || losses.observer) {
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
      null,
      null,
    )
    losses.infiltrated += ledger[0] * area
    losses.percolated += ledger[1] * area
    losses.sewer += ledger[2] * area
    if (losses.drainage) losses.sewer += losses.drainage.remove(flow, dt)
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
      null,
      null,
    )
    if (status || !Number.isFinite(ledger[0])) throw new Error('Native transport error ' + status)
    flow.waveSpeed = ledger[0]
    flow.outflow += ledger[1]
    flow.eastRate = ledger[2]
    flow.clip += ledger[3]
    flow.seconds += dt
    flow.steps++
  }
  return { step }
}

export function batchHooks(): Hooks {
  return process.env.RAINPRINT_NATIVE === '1' ? nativeDriver() : {}
}
