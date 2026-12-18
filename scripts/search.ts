import { mainIds, candidates, searchFactor } from '../src/model/protocol.ts'
import { batch, trial } from './batch.ts'

export const searchCases = candidates.flatMap((candidate) =>
  mainIds.map((id) => trial(id, searchFactor, candidate)),
)
export const search = () => batch(searchCases, 'Frozen search')
