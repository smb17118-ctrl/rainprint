import { readGrid, type Site } from '../src/model/site.ts'
import { type Key } from '../src/model/portfolios.ts'
import { fieldScope } from '../src/model/fieldwork.ts'
import { lots, drawingID } from '../src/model/deliverables.ts'
import { readPlans } from './optimize.ts'
import { bytes, folder, json } from './local-site.ts'

type Scope = ReturnType<typeof fieldScope> & { drawing: string; blocks: number; cells: number }

export function fieldwork() {
  const { options } = readPlans()
  const grid = readGrid(json<Site>(folder + 'site.json'), bytes('grid.gz'))
  const byPlan = {} as Record<Key, Scope>
  for (const { id, plan } of options) {
    const units = lots(grid, plan)
    byPlan[id] = {
      drawing: drawingID(units),
      blocks: new Set(units.map((u) => u.block)).size,
      cells: units.length,
      ...fieldScope(units),
    }
  }
  return byPlan
}
