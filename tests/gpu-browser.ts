import { createGPU } from '../src/gpu/solver.ts'
import { readGrid, readPacked, type Site, type Footprint } from '../src/model/site.ts'
import { prepare, designStorms, exposureIndex, readSensors } from '../src/model/hydrology.ts'
import { frameMetrics, score } from '../src/model/metrics.ts'
import type { Run } from '../src/model/simulate.ts'
import { sum } from '../src/model/statistics.ts'
import { sampleRGBAHazard } from '../src/model/hazard.ts'
import { impacts, lossParts } from '../src/model/impact.ts'

const fetchBytes = async (path: string) => new Uint8Array(await (await fetch(path)).arrayBuffer())
export async function compare(factor: number, independent: boolean) {
  const folder = '/scenarios/hollis/'
  const site: Site = await (await fetch(folder + 'site.json')).json()
  const grid = readGrid(site, await fetchBytes(folder + 'grid.gz'))
  const footprints = readPacked<Footprint[]>(await fetchBytes(folder + 'buildings.gz'))
  const ref: Run = await (await fetch('/reference/cpu.json')).json()
  const mesh = prepare(grid, factor, ref.candidate),
    idx = exposureIndex(mesh, footprints)
  const maximum = new Float64Array(await (await fetch('/reference/max.bin')).arrayBuffer())
  const schedule: number[][] = await (await fetch('/reference/schedule.json')).json()
  const storm = designStorms()[1]
  if (!ref.impact) throw new Error('Re-run the CPU gate to generate the hazard and damage baselines')
  // Recover both parts of each CPU loss from the actual Float64 raster.
  // Identical totals also guard against accidentally mixing reference files.
  const check = lossParts(idx, maximum)
  if (
    maximum.length !== mesh.nx * mesh.ny ||
    check.damage.some((n, i) => n !== ref.impact!.damage[i]) ||
    ref.impact.firstContact?.some((n, i) => n !== check.firstContact[i])
  )
    throw Error('CPU loss and reference peak raster do not match')
  const reference = { ...ref.impact, firstContact: check.firstContact }
  const gpu = createGPU(mesh, document.createElement('canvas'), independent)
  const hazard = new Float32Array(mesh.nx * mesh.ny)
  const start = performance.now()
  try {
    let time = 0,
      steps = 0,
      peakArea = 0,
      peakRoad = 0,
      peakHarm = 0,
      peakVolume = 0,
      finalVolume = 0
    let worstCFL = 0
    for (let minute = 1; minute <= storm.rain.length; minute++) {
      const stop = minute * 60
      if (independent) {
        const group = gpu.advanceInterval(60, storm.rain[minute - 1] / 60000)
        steps += group.steps
        worstCFL = Math.max(worstCFL, group.worstCFL)
      } else
        while (time < stop) {
          const estimate = steps % 128 === 0 ? gpu.stableDt() : null
          const dt = schedule[steps][0]
          if (estimate) worstCFL = Math.max(worstCFL, dt / estimate)
          if (!(dt > 0)) throw new Error('Invalid GPU clock')
          gpu.step(dt, storm.rain[minute - 1] / 60000)
          time += dt
          steps++
        }
      const metrics = frameMetrics(
        mesh,
        idx,
        gpu.depth((rgba) => sampleRGBAHazard(hazard, rgba)),
      )
      peakArea = Math.max(peakArea, metrics.area)
      peakRoad = Math.max(peakRoad, metrics.street)
      peakHarm = Math.max(peakHarm, metrics.harmful)
      peakVolume = Math.max(peakVolume, metrics.volume)
      finalVolume = metrics.volume
    }
    const model = gpu.peak()
    const seconds = (performance.now() - start) / 1000
    const clipped = sum(gpu.clip()) * mesh.dx ** 2
    if (maximum.length !== model.length) throw new Error('Map dimensions disagree')
    let delta = 0,
      volume = 0,
      cells = 0
    for (let i = 0; i < model.length; i++) {
      if (!Number.isFinite(model[i]) || model[i] < 0) throw new Error('Non-finite or negative peak')
      if (Math.max(maximum[i], model[i]) > 0.05) {
        delta += Math.abs(model[i] - maximum[i])
        volume += maximum[i]
        cells++
      }
    }
    const kpi = {
      ...score(mesh, idx, model),
      area: peakArea,
      street: peakRoad,
      harmful: peakHarm,
      volume: peakVolume,
    }
    const sensor = readSensors(mesh, model)
    const relative = (v: number, x: number) =>
      x === 0 ? (v === 0 ? 0 : Infinity) : Math.abs(v - x) / Math.abs(x)
    const impact = impacts(idx, model, hazard, mesh.openArea)
    const errors = {
      ...Object.fromEntries(
        impact.damage.map((v, i) => ['damage' + i, relative(v, reference.damage[i])]),
      ),
      ...Object.fromEntries(
        impact.firstContact.map((v, i) => ['firstContact' + i, relative(v, reference.firstContact[i])]),
      ),
      ...Object.fromEntries(
        impact.hazard.map((v, i) => ['hazard' + i, relative(v, reference.hazard[i])]),
      ),
      ...Object.fromEntries(sensor.map((v, k) => ['sensor' + k, relative(v, ref.deepest[k])])),
      ...Object.fromEntries(
        kpi.affected.map((v, k) => ['buildings' + k, relative(v, ref.kpi.affected[k])]),
      ),
      ...Object.fromEntries(
        (['residential', 'basements', 'area', 'street', 'harmful', 'volume'] as const).map((key) => [
          key,
          relative(kpi[key], ref.kpi[key]),
        ]),
      ),
    }
    if (!independent && steps !== schedule.length) throw Error('Incomplete reference schedule')
    if (independent && worstCFL > 1.00001) throw Error('Adaptive time step exceeded the CFL tolerance')
    const mapError = delta / volume,
      volumeError = relative(finalVolume, ref.budget.surface)
    const maxKpi = Math.max(...Object.values(errors))
    const pass =
      cells > 0 && mapError <= 0.02 && volumeError <= 0.005 && maxKpi <= 0.02 && clipped === 0
    return {
      pass,
      storm: storm.id,
      drainage: ref.candidate,
      mm: storm.mm,
      minutes: storm.rain.length,
      nx: mesh.nx,
      ny: mesh.ny,
      dx: mesh.dx,
      renderer: gpu.renderer,
      independent,
      steps,
      seconds,
      worstCFL,
      clipped,
      cells,
      mapError,
      volumeError,
      maxKpi,
      errors,
      impact,
      referenceImpact: reference,
      cpu: ref.kpi,
      gpu: kpi,
      sensor,
      refSensor: ref.deepest,
    }
  } finally {
    gpu.dispose()
  }
}
Object.assign(window, { compare })
