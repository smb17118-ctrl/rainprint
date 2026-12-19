import type { Kind } from './practices.ts'

type Unit = { kind: Kind; cell: number }
type GridIndex = { site: { nx: number; ny: number }; building: ArrayLike<number> }
type Mark = { surveyGroup: string; groupCells: number }
const roof = (k: Kind) => k === 'green' || k === 'blue'

/** Field checks need a finer unit than a tax block. Within a plan, group
 * roof allowances by the intersected footprint and ground work by connected
 * cells of the same practice. Cells sharing only a corner stay separate.
 * These identifiers are scoped to a drawing, not to a person or property. */
export function surveyGroups<T extends Unit>(grid: GridIndex, units: readonly T[]): (T & Mark)[] {
  const { nx, ny } = grid.site
  const cells = new Map<number, Kind>()
  const roofCells = new Map<number, number[]>()
  for (const { kind, cell } of units) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= nx * ny || cells.has(cell))
      throw Error('Invalid or duplicate survey cell')
    cells.set(cell, kind)
    if (roof(kind)) {
      const id = grid.building[cell]
      if (!Number.isInteger(id) || id <= 0) throw Error('Roof cell has no mapped footprint')
      let list = roofCells.get(id)
      if (!list) {
        list = []
        roofCells.set(id, list)
      }
      list.push(cell)
    }
  }
  const groups = new Map<number, Mark>()
  const mark = (prefix: string, list: number[]) => {
    const first = list.reduce((a, b) => Math.min(a, b))
    const surveyGroup = prefix + '-' + first
    for (const cell of list) groups.set(cell, { surveyGroup, groupCells: list.length })
  }
  for (const list of roofCells.values()) mark('roof', list)
  for (const { cell, kind } of units) {
    if (groups.has(cell)) continue
    const list = [cell]
    cells.delete(cell)
    const visit = (n: number) => {
      if (cells.get(n) === kind) {
        cells.delete(n)
        list.push(n)
      }
    }
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      if (p % nx > 0) visit(p - 1)
      if (p % nx < nx - 1) visit(p + 1)
      visit(p - nx)
      visit(p + nx)
    }
    mark(kind, list)
  }
  return units.map((item) => ({ ...item, ...groups.get(item.cell)! }))
}

export function fieldScope(items: readonly (Unit & Mark & { share: number })[]) {
  const roofs = new Set<string>()
  const garden = new Map<string, number>()
  const sewer = new Set<string>()
  let partial = 0
  for (const i of items) {
    if (roof(i.kind)) roofs.add(i.surveyGroup)
    if (i.kind === 'garden') garden.set(i.surveyGroup, i.groupCells)
    if (i.kind === 'sewer') sewer.add(i.surveyGroup)
    if (i.share < 1) partial++
  }
  const sizes = [...garden.values()]
  return {
    roofFootprints: roofs.size,
    gardenPatches: sizes.length,
    singleGardens: sizes.filter((n) => n === 1).length,
    largestGardenCells: sizes.reduce((s, v) => Math.max(s, v), 0),
    sewerPatches: sewer.size,
    partialCells: partial,
  }
}
