import P from './parameters.json' with { type: 'json' }
import type { Candidate } from './hydrology.ts'

export const searchFactor = P.search.factor.value
export const candidates: Candidate[] = [
  ...P.search.capacity.value.map((capacity) => ({ level: 'L0' as const, capacity })),
  ...P.search.capacity.value.flatMap((capacity) =>
    P.inlet.clog.value.map((clog) => ({ level: 'L1' as const, capacity, clog })),
  ),
]
export const candidateKey = (c: Candidate) =>
  [c.level, c.capacity, c.clog, c.pipeMm].filter((s) => s !== undefined).join('-')
export const mainIds = ['2025-10-30', '2026-05-20', '2026-08-20', '2026-11-12']
export const controlIds = ['2026-08-23', '2026-09-27']
