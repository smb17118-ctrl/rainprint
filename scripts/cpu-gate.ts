import { mkdirSync, writeFileSync } from 'node:fs'
import { localSite } from './local-site.ts'
import { batchHooks } from './accelerator.ts'
import { designStorms, prepare } from '../src/model/hydrology.ts'
import { simulate } from '../src/model/simulate.ts'
import { sampleHazard } from '../src/model/hazard.ts'
import { impacts } from '../src/model/impact.ts'

const { grid, footprints } = localSite()
const factor = Number(process.argv[2] ?? 4)
const inlets = process.argv.includes('--inlets')
const mesh = prepare(grid, factor, inlets ? { level: 'L1', capacity: 38.1, clog: 0.5 } : undefined)
const storm = designStorms()[1]
const schedule: number[][] = []
const hazard = new Float32Array(mesh.nx * mesh.ny)
const start = performance.now()
const { run, state } = simulate(mesh, footprints, storm, {
  ...(factor === 1 ? batchHooks() : {}),
  before({ flow }, dt, rate) {
    schedule.push([dt, rate])
  },
  minute({ flow }, minute) {
    sampleHazard(hazard, flow.h, flow.hu, flow.hv)
    if (minute % 10 === 0)
      console.log(
        minute +
          ' min, steps ' +
          flow.steps +
          ', wall ' +
          Math.round((performance.now() - start) / 1000) +
          ' s',
      )
  },
})
const path = '.cache/gate/' + factor + (inlets ? '-L1' : '') + '/'
mkdirSync(path, { recursive: true })
writeFileSync(path + 'schedule.json', JSON.stringify(schedule))
run.impact = impacts(state.idx, state.flow.peak, hazard, mesh.openArea)
writeFileSync(path + 'cpu.json', JSON.stringify(run))
writeFileSync(path + 'max.bin', new Uint8Array(state.flow.peak.buffer))
console.log('reference', run.kpi, run.budget)
