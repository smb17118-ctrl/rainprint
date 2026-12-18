import { readFileSync } from 'node:fs'
import { finalists } from './finalists.ts'
import { saveJSON } from './fit.ts'
import { assess, database } from './observational.ts'
import { mainIds } from '../src/model/protocol.ts'
import { trial, runPath } from './batch.ts'
import { withImpacts } from './impact.ts'
import { publishReference } from './reference.ts'
import { writeValidationReport } from './report.ts'
const picks = await finalists()
const db = database(picks)
const evidence = assess(db)
saveJSON('results/validation-inputs.json', db, false)
saveJSON('results/validation.json', evidence)
for (const id of mainIds) {
  const job = trial(id, 1, evidence.shipped)
  publishReference(withImpacts(job), readFileSync(runPath(job) + 'frames.gz'))
}
writeValidationReport()
console.log(
  'Validation',
  evidence.cases,
  'cases. Held out',
  evidence.held.pooled,
  'Calibration',
  evidence.calibration.pooled,
)
