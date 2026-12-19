/** Numeric copy is written as {{@key}}. A tagged value is formatted from
 * its source once. The transaction is checked against the visible text again
 * locally and in CI. Technical addresses are not part of the narrative. */
import assert from 'node:assert/strict'
import { type Usage, type Display, Register } from './claims.ts'
import { markdownCopy } from './copy.ts'

type Spec = [string, Display?, string?]
const ui = (path: string, fmt: Display = 'as written', meaning?: string): Spec => [
  'results/interface.json#/' + path,
  fmt,
  meaning,
]
const config = (path: string, fmt: Display = 'as written') => ui('configuration/' + path, fmt)
const from = (name: string, key: string, fmt: Display = 'as written', meaning?: string): Spec => [
  'results/' + name + '.json#/' + key,
  fmt,
  meaning,
]
const external = (key: string, number = 0): Spec => ['publications/' + key, `token ${number}`]
const best = (key: string, fmt: Display = 'as written') => from('optimizer', 'options/1/' + key, fmt)
const control = (key: string, fmt: Display = 'as written') => from('placements', 'result/' + key, fmt)
const trace = (key: string, fmt: Display = 'as written') => from('trace-2026-05-20', key, fmt)
export const copyFacts: Record<string, Spec> = {
  sewerRate: external('newSewers'),
  priorityYears: external('priority', 1),
  annualBillions: external('priority'),
  pilotMillions: external('pilot'),
  pilotGallons: external('pilotStorage'),
  idaIn: external('idaRain', 1),
  idaYear: external('idaDate', 1),
  deaths: external('lives', 0),
  belowGradeDeaths: external('lives', 1),
  exposedBillions: external('exposure'),
  oneIn: external('exposure', 2),
  returnYears: external('exposure', 3),
  tour: config('tourSeconds'),
  model: config('engine', 'token 0'),
  street: config('sites/0', 'token 0'),
  avenue: config('sites/0', 'token 1'),
  sensors: config('sensorCount'),
  sheets: config('pageCount'),
  paper: config('format', 'token 0'),
  webgl: config('webgl', 'token 0'),
  cpu: config('cpuPrecision', 'token 0'),
  node: config('nodeMajor'),
  e2e: config('dataCheck', 'token 0'),
  l0: config('levelNames/0', 'token 0'),
  l1: config('levelNames/1', 'token 0'),
  view3d: config('mapDimensions/1', 'token 0'),
  view2d: config('mapDimensions/0', 'token 0'),
  practices: config('registeredPractices'),
  threshold: config('thresholdsIn/1'),
  minor: config('thresholdsIn/0'),
  severe: config('thresholdsIn/2'),
  priceYear: config('priceYear'),
  terrain: config('terrainReference', 'token 0'),
  mayYear: ui('dates/featured', 'token 0'),
  mayDay: ui('dates/featured', 'token 2'),
  date: ui('dates/featured'),
  measured: from('observations', 'storms/1/peaks/0', 'fixed 2'),
  wholeDepth: from('observations', 'storms/1/peaks/0', 'fixed 0'),
  mayIn: ui('events/1/inches', 'fixed 2'),
  mayGauge: from('observations', 'storms/1/gauges/JFK/mm'),
  mayMM: from('observations', 'storms/1/mm', 'fixed 1'),
  network: from('observations', 'networkEventsMay20Local'),
  mayDuration: ui('events/1/duration'),
  testCount: ui('checks/count'),
  passed: ui('checks/passed'),
  folds: ui('study/folds'),
  heldProfiles: ui('study/sensorEvents'),
  training: ui('study/trainingStorms'),
  grids: ui('study/candidates'),
  smallStorms: ui('study/controlEvents'),
  designCount: ui('study/designStorms'),
  peakTolerance: ui('study/tolerances/depthPct'),
  timeTolerance: ui('study/tolerances/timeMin'),
  target: ui('study/tolerances/minimumPct'),
  depthHits: from('validation', 'held/pooled/depthHits'),
  timeHits: from('validation', 'held/pooled/timeHits'),
  depthPct: from('validation', 'held/pooled/depthFraction', 'percent 1'),
  timePct: from('validation', 'held/pooled/timeFraction', 'percent 1'),
  profiles: from('validation', 'held/pooled/count'),
  calDepthHits: from('validation', 'calibration/pooled/depthHits'),
  ref: from('domain', 'dx'),
  columns: from('domain', 'nx', 'grouped'),
  rows: from('domain', 'ny', 'grouped'),
  screen: from('optimizer', 'dx'),
  searchGrid: from('gpu', 'dx'),
  inlets: from('inventory', 'inlets', 'grouped'),
  buildings: from('inventory', 'mainBuildings', 'grouped'),
  mapped: from('domain', 'included', 'percent 0'),
  experimentalBudget: best('cost/capital/1', 'dollars in millions'),
  starterBudget: from('optimizer', 'options/0/cost/capital/1', 'dollars in millions'),
  minCost: best('cost/capital/0', 'millions 2'),
  maxCost: best('cost/capital/2', 'millions 2'),
  annual: best('cost/maintenance/1', 'grouped'),
  sites: best('cells', 'grouped'),
  designBlocks: best('cost/blocks'),
  storage: best('cost/storage', 'grouped'),
  planting: best('cost/vegetated', 'grouped'),
  roofArea: best('cost/lines/0/quantity', 'grouped'),
  gardenArea: best('cost/lines/1/quantity', 'grouped'),
  planCount: ui('design/plans'),
  suiteCount: ui('design/publishedRuns'),
  rounds: ui('design/rounds'),
  placementCount: control('count'),
  beaten: control('beaten'),
  better: ui('design/moreEffective'),
  volume: control('target', 'grouped'),
  median: control('median', 'grouped'),
  average: control('mean', 'grouped'),
  avgImprovement: ui('design/reductionVsMeanPercent', 'fixed 1'),
  smallSites: ui('design/smallSites'),
  feasible: ui('design/smallCases'),
  exhaustive: control('fraction', 'percent 0'),
  mayHeldWhole: ui('study/mayHeldIn', 'fixed 0'),
  mayHeld: ui('study/mayHeldIn', 'fixed 2'),
  mayError: ui('study/mayErrorIn', 'fixed 2'),
  touchedRoofs: from('fieldwork', 'showcase/roofFootprints'),
  gardenPatches: from('fieldwork', 'showcase/gardenPatches'),
  singleGardens: from('fieldwork', 'showcase/singleGardens'),
  medianCloser: from('peak-check', 'pooled/closer'),
  tooLow: from('peak-check', 'pooled/below'),
  mayPeak: ui('may/sensorIn/0', 'fixed 2'),
  afterPeak: ui('may/sensorIn/1', 'fixed 2'),
  starterPeak: ui('may/starterSensorIn', 'fixed 2'),
  starterExposed: ui('may/starter', 'grouped'),
  rainEnd: from('after-rain', '2/rain'),
  latePeak: from('after-rain', '2/base/minute'),
  followWindow: from('after-rain', '2/minutes'),
  starterSave: ui('may/starterGain', 'grouped'),
  stageShare: ui('may/starterPercent', 'fixed 1'),
  greyPeak: ui('may/sewerSensorIn', 'fixed 2'),
  districtGap: ui('may/sewerMinusSurface', 'fixed 0'),
  localGap: ui('may/surfaceMinusSewerIn', 'fixed 2'),
  greyExposed: ui('may/sewer', 'grouped'),
  exposed: ui('may/initial', 'grouped'),
  reduced: ui('may/after', 'grouped'),
  saved: ui('may/avoided', 'grouped'),
  savedPct: ui('may/percent', 'fixed 2'),
  deltaHomes: ui('may/residential'),
  deltaBelow: ui('may/belowGrade'),
  savedUSD: ui('may/avoidedUSD', 'grouped'),
  areaShare: trace('half/area', 'percent 1'),
  waterShare: trace('half/amount', 'percent 1'),
  rainTags: trace('tags', 'grouped'),
  tracks: trace('samples', 'grouped'),
  tagged: trace('estimated', 'grouped'),
  tagMinute: trace('minute'),
  tagDifference: trace('error', 'percent 2'),
  p1: from('tagging', 'r2', 'fixed 5'),
}

export function prose(template: string, r: Register, file: string) {
  const full: string[] = [],
    uses: Usage[] = []
  for (const [i, line] of template.replaceAll('\r\n', '\n').split('\n').entries()) {
    const ids: string[] = []
    const rendered = line.replace(/\{\{@([a-zA-Z0-9_-]+)\}\}/g, (_, key: string) => {
      if (!Object.hasOwn(copyFacts, key)) throw new Error('Unknown display name ' + key)
      const id = 'copy.' + key
      ids.push(r.add(id, ...copyFacts[key]))
      return r.facts[id].value
    })
    full.push(rendered)
    const row = markdownCopy(file, rendered)[0]
    if (row) uses.push(r.bind({ ...row, line: i + 1 }, ids))
    else if (ids.length) throw new Error('Invisible claim in ' + file + ' on line ' + (i + 1))
  }
  return { body: full.join('\n'), uses }
}

export function timedScript(lines: { start: string; end: string; copy: string }[], r: Register) {
  return lines.map((line, i) => {
    const start = r.add('clock.start' + i, 'results/film.json#/cues/' + i + '/start')
    const end = r.add('clock.end' + i, 'results/film.json#/cues/' + i + '/end')
    const body = prose(line.copy, r, 'submission/script.md')
    const ids = [start, end, ...body.uses.flatMap((u) => u.claims)]
    const text = '- ' + line.start + '–' + line.end + ' · ' + body.body
    const row = markdownCopy('submission/script.md', text)[0]
    return { text, usage: r.bind(row, ids) }
  })
}

export function verifyWords(file: string, copy: string, uses: Usage[], r: Register) {
  const lines = markdownCopy(file, copy)
  assert.equal(lines.length, uses.length, 'Unlisted or deleted numeric lines in ' + file)
  lines.forEach((row, i) => {
    assert.equal(row.file, uses[i].file)
    assert.equal(row.line, uses[i].line, 'Unregistered copy location in ' + file)
    assert.deepEqual(
      r.bind(row, uses[i].claims),
      uses[i],
      'Number, unit or context changed in ' + file + ':' + row.line,
    )
  })
  return lines.reduce((n, row) => n + row.values.length, 0)
}
