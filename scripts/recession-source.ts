import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Experiment } from './batch.ts'
import { folder } from './local-site.ts'
import { followUpMinutes } from './recession-study.ts'

export const digestBytes = (input: string | Uint8Array) =>
  createHash('sha256').update(input).digest('hex')
const sources = [
  'src/gpu/solver.ts',
  'src/gpu/shaders.ts',
  'src/model/site.ts',
  'src/model/hydrology.ts',
  'src/model/metrics.ts',
  'src/model/parameters.json',
  'src/model/drainage.ts',
  'scripts/recession-browser.ts',
  folder + 'grid.gz',
  folder + 'buildings.gz',
  folder + 'site.json',
]
const fingerprint = sources.map((f) => digestBytes(readFileSync(f)))

export const studySource = (job: Experiment) =>
  digestBytes(JSON.stringify({ job, fingerprint, followUpMinutes }))
