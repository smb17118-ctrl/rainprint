import { createGPU } from './gpu/solver.ts'
import { impacts } from './model/impact.ts'
import { sampleHazard, sampleRGBAHazard } from './model/hazard.ts'
import { exposureIndex, prepare, readSensors, type Mesh } from './model/hydrology.ts'
import { frameMetrics, score } from './model/metrics.ts'
import { simulate, type Minute } from './model/simulate.ts'
import type { Trial, TrialResult, TrialMessage } from './live.ts'

const send = (data: TrialMessage) => self.postMessage(data)
function frames(mesh: Mesh, storm: Trial['storm']) {
  const { nx, ny } = mesh
  const stride = Math.ceil(storm.rain.length / 48)
  const length = Math.ceil(storm.rain.length / stride) + 1
  const time: number[] = [],
    values = new Uint8Array(nx * ny * length)
  function sample(h: ArrayLike<number>, minute: number) {
    if (minute % stride === 0 || minute === storm.rain.length) {
      const offset = time.length * nx * ny
      time.push(minute)
      for (let c = 0; c < nx * ny; c++)
        if (h[c] >= 0.015) values[offset + c] = Math.min(255, Math.round(h[c] * 100))
      send({ percent: Math.round((100 * minute) / storm.rain.length) })
    }
  }
  return { sample, result: { nx, ny, time, values, length } }
}
function runGpu(mesh: Mesh, { storm, buildings }: Trial): TrialResult {
  const gpu = createGPU(mesh, new OffscreenCanvas(1, 1))
  try {
    const idx = exposureIndex(mesh, buildings)
    const hazard = new Float32Array(mesh.nx * mesh.ny)
    const series: Minute[] = []
    const { sample, result } = frames(mesh, storm)
    let time = 0,
      steps = 0
    for (let i = 0; i <= storm.rain.length; i++) {
      while (time < i * 60) {
        const dt = Math.min(i * 60 - time, gpu.stableDt())
        if (!Number.isFinite(dt) || dt < 0.001) throw new Error('CFL reduction failed')
        gpu.step(dt, storm.rain[i - 1] / 60000)
        time += dt
        steps++
      }
      const h = gpu.depth((rgba) => sampleRGBAHazard(hazard, rgba))
      series.push({ sensor: readSensors(mesh, h), ...frameMetrics(mesh, idx, h) })
      sample(h, i)
    }
    const peak = gpu.peak()
    if (gpu.clip().some((v) => v !== 0) || peak.some((v) => !Number.isFinite(v)))
      throw new Error('Invalid depth')
    const kpi = score(mesh, idx, peak)
    for (const key of ['volume', 'area', 'street', 'harmful'] as const)
      kpi[key] = Math.max(...series.map((s) => s[key]))
    return {
      mode: 'GPU',
      dx: mesh.dx,
      steps,
      kpi,
      deepest: readSensors(mesh, peak).map((_, k) => Math.max(...series.map((s) => s.sensor[k]))),
      impact: impacts(idx, peak, hazard, mesh.openArea),
      series,
      frames: result,
    }
  } finally {
    gpu.dispose()
  }
}
function runTrial(input: Trial): TrialResult {
  const { grid, buildings, storm, candidate, factor, edits } = input
  const mesh = prepare(grid, factor, candidate, edits, storm.id)
  if (input.gpu && typeof OffscreenCanvas !== 'undefined' && candidate.level !== 'L2') {
    try {
      return runGpu(mesh, input)
    } catch {
      // A context can be lost under memory pressure. Restart from dry on the CPU.
      send({ percent: 0 })
    }
  }
  const { sample, result } = frames(mesh, storm)
  const hazard = new Float32Array(mesh.nx * mesh.ny)
  const { run, state } = simulate(mesh, buildings, storm, {
    minute: ({ flow }, i) => {
      sample(flow.h, i)
      sampleHazard(hazard, flow.h, flow.hu, flow.hv)
    },
  })
  return {
    mode: 'Worker',
    dx: mesh.dx,
    steps: run.steps,
    kpi: run.kpi,
    impact: impacts(state.idx, state.flow.peak, hazard, mesh.openArea),
    deepest: run.deepest.map((_, k) => Math.max(...run.series.map((s) => s.sensor[k]))),
    series: run.series,
    frames: result,
  }
}
self.onmessage = (e: MessageEvent<Trial>) => {
  try {
    send({ done: runTrial(e.data) })
  } catch (error) {
    send({ error: String(error) })
  }
}
