/** Exercise all seven practices on real eligible Hollis cells, or inspect
 * a selected production plan. Test files stay outside the release tree. */
import { writeFileSync, mkdirSync } from 'node:fs'
import { localSite } from './local-site.ts'
import { readPlans } from './optimize.ts'
import { bit, inventory, kinds, validatePlan, type Plan } from '../src/model/practices.ts'
import { lots, planCSV, planDXF, planGeoJSON, siteCSV } from '../src/model/deliverables.ts'

const { grid, footprints } = localSite()
const inv = inventory(grid, footprints)
const name = process.argv[2]
const occupied = new Set<number>()
const plan: Plan = name
  ? readPlans().options.find((o) => o.id === name)!.plan
  : kinds.flatMap((kind, k) => {
      const result: Plan = []
      for (const share of [1, 0.25]) {
        const c = inv.eligible.findIndex(
          (f, i) => i > (grid.block.length * (k + 1)) / 10 && !!(bit(kind) & f) && !occupied.has(i),
        )
        if (c < 0) throw new Error('Empty fixture ' + kind)
        occupied.add(c)
        result.push({ kind, block: grid.block[c], cells: [c], share })
      }
      return result
    })
validatePlan(inv, plan)
const items = lots(grid, plan)
const root = 'test-results/cad/'
mkdirSync(root, { recursive: true })
writeFileSync(root + 'plan.geojson', planGeoJSON(grid.site, items))
writeFileSync(root + 'plan.dxf', planDXF(grid.site, items))
writeFileSync(root + 'plan.csv', planCSV(items))
writeFileSync(root + 'plan.sites.csv', siteCSV(grid.site, items))
console.log(name ?? 'Mixed practice test', items.length, 'cells')
