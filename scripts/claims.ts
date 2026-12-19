/** A display value must be reproducible from a JSON pointer or a reviewed,
 * dated quotation. A claim with no source is a build failure. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { numbers, type Occurrence } from './copy.ts'
import { publications } from './public-facts.ts'

export type Display =
  | 'as written'
  | 'absolute'
  | 'two digits'
  | 'grouped'
  | 'percent'
  | 'dollars in millions'
  | `token ${number}`
  | `fixed ${number}`
  | `percent ${number}`
  | `millions ${number}`
export type Claim = { source: string; format: Display; value: string; meaning?: string }
export type Usage = { file: string; line: number; claims: string[]; fingerprint: string }
export type Facts = Record<string, Claim>
type Primitive = string | number
export type Dataset = (file: string) => unknown

export function inputs(): Dataset {
  const cache = new Map<string, unknown>()
  return (file) => {
    assert(/^results\/[A-Za-z0-9_-]+\.json$/.test(file), 'Expected a results file')
    if (!cache.has(file)) cache.set(file, JSON.parse(readFileSync(file, 'utf8')))
    return cache.get(file)
  }
}

export function resolve(source: string, get: Dataset): Primitive {
  if (source.startsWith('publications/')) {
    const ref = publications[source.slice(13) as keyof typeof publications]
    assert(
      ref?.quote && /^https:\/\//.test(ref.url) && /^\d{4}-\d\d-\d\d$/.test(ref.accessed),
      'Unverified external source ' + source,
    )
    return ref.quote
  }
  const [file, pointer] = source.split('#')
  assert(pointer?.startsWith('/'), 'Expected a JSON pointer in ' + source)
  let value = get(file)
  for (const item of pointer.slice(1).split('/')) {
    const key = item.replaceAll('~1', '/').replaceAll('~0', '~')
    assert(value && typeof value === 'object' && Object.hasOwn(value, key), 'Unknown path ' + source)
    value = (value as Record<string, unknown>)[key]
  }
  assert(
    typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)),
    'No displayable result for ' + source,
  )
  return value
}

export function display(input: Primitive, rule: Display): string {
  const n = Number(rule.split(' ').at(-1))
  if (rule === 'as written') return String(input)
  if (rule.startsWith('token ')) {
    const token = numbers(String(input))[n]
    if (token === undefined) throw new Error('Missing token in ' + input)
    return token
  }
  assert(typeof input === 'number', 'Number needed for ' + rule)
  if (rule === 'absolute') return String(Math.abs(input))
  if (rule === 'two digits') return String(input).padStart(2, '0')
  if (rule === 'grouped') return Math.round(input).toLocaleString('en-US')
  if (rule === 'percent') return String(100 * input)
  if (rule === 'dollars in millions') return String(Math.round(input * 100) / 1e8)
  if (rule.startsWith('fixed ')) return input.toFixed(n)
  if (rule.startsWith('percent ')) return (input * 100).toFixed(n)
  if (rule.startsWith('millions ')) return (input / 1e6).toFixed(n)
  throw new Error('Unknown format ' + rule)
}

export class Register {
  get: Dataset
  facts: Facts = {}
  constructor(get = inputs()) {
    this.get = get
  }

  add(id: string, source: string, format: Display = 'as written', meaning?: string) {
    const value = display(resolve(source, this.get), format)
    assert(numbers(value).length, 'Expected a numeric value for ' + id)
    const fact = { source, format, value, ...(meaning ? { meaning } : {}) }
    if (Object.hasOwn(this.facts, id)) assert.deepEqual(this.facts[id], fact, 'Conflicting claim ' + id)
    this.facts[id] = fact
    return id
  }

  bind(copy: Occurrence, ids: string[]): Usage {
    const expected = ids.flatMap((id) => {
      assert(Object.hasOwn(this.facts, id), 'Missing claim ' + id)
      return numbers(this.facts[id].value)
    })
    assert.deepEqual(
      copy.values,
      expected,
      copy.file +
        ':' +
        copy.line +
        ' does not match the source of ' +
        ids.join(', ') +
        '. Got ' +
        copy.values +
        ' instead of ' +
        expected,
    )
    // Include signs, unit text and context. Whitespace has already been normalized.
    const fingerprint = createHash('sha256').update(copy.text).digest('hex')
    return { file: copy.file, line: copy.line, claims: ids, fingerprint }
  }

  audit(entries: Facts) {
    for (const [id, c] of Object.entries(entries)) {
      const expected = display(resolve(c.source, this.get), c.format)
      assert.equal(c.value, expected, 'Stale value for ' + id + ' at ' + c.source)
    }
  }
}

// Deliberately narrow exclusions. These are DOM format strings, source
// identifiers, drawing instructions and GLSL, never displayed as prose.
export function technical({ file, text }: Occurrence) {
  // Intl hour cycle, UTC suffix and offset padding are part of the timestamp format.
  if (file.endsWith('/event-time.ts') && ['h23', ':00Z', '0'].includes(text)) return true
  if (
    [
      ':00',
      '2-digit',
      'WebGL2RenderingContext',
      'webgl2',
      '2d',
      '(max-width: 559px), (max-width: 760px) and (min-height: 560px)',
      ';charset=utf-8',
      '9999-12-31',
    ].includes(text)
  )
    return true
  if (file.endsWith('/scene.ts') && text.includes('void main(')) return true
  if (
    file.endsWith('/charts.ts') &&
    (/^(<linearGradient |" stroke=)/.test(text) || ['2 3', '0)'].includes(text))
  )
    return true
  if (
    (file.endsWith('/distribution.ts') && text === '4 4') ||
    (file.endsWith('/report.ts') && text === '7 4')
  )
    return true
  if (file.endsWith('/deliverables.ts') && ['0', 'AC1015', 'm2'].includes(text)) return true
  if (text === 'L2' && (file.endsWith('/hydrology.ts') || file.endsWith('/solver.worker.ts')))
    return true
  return false
}

export function bindApp(rows: Occurrence[], r: Register) {
  const ui = (id: string, path: string, format: Display = 'as written') =>
    r.add(id, 'results/interface.json#/' + path, format)
  const config = (key: string, format: Display = 'as written', id = key) =>
    ui(id, 'configuration/' + key, format)
  const controls = (id: string) => ui(id, 'study/tolerances/' + id)
  const road = () => config('sites/0', 'token 0', 'streetName')
  const screen = () => r.add('designGrid', 'results/optimizer.json#/dx')
  const unit = (i: number) => config('thresholdsIn/' + i)
  const scale = (token: string) => {
    for (const system of ['metric', 'us']) {
      for (let i = 0; i < 5; i++) {
        const path = 'depthKey/' + system + '/' + i
        if (
          display(resolve('results/interface.json#/configuration/' + path, r.get), 'token 0') === token
        )
          return config(path, 'token 0')
      }
    }
    throw new Error('Unverified water depth tick ' + token)
  }
  const level = (index: string) => config('levelNames/' + index, 'token 0')
  function keys(row: Occurrence): string[] {
    const { file, text, values: v } = row
    const a = v[0]
    if (/^L[01]$/.test(text)) return [level(a)]
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      for (let i = 0; i < 6; i++) {
        const path = 'results/observations.json#/storms/' + i + '/id'
        if (resolve(path, r.get) === text) return [r.add('event' + i, path)]
      }
    }
    if (file.endsWith('/format.ts')) return [scale(a)]
    if (text === '0') return [config('zero')]
    if (file.endsWith('/shell.ts'))
      return [config('tourSeconds'), config('initialPlayback'), config('sensorCount')]
    if (text.includes('2D replay')) return [config('mapDimensions/0', 'token 0')]
    if (text.includes('3D with')) return [config('mapDimensions/1', 'token 0')]
    if (text.includes('32 m')) return [screen()]
    if (text.includes('$0')) return [config('zero')]
    if (text.includes('L0') || text.includes('L1')) return v.map(level)
    if (file.endsWith('/plan-sheet.ts')) {
      if (text.startsWith('C-')) return [config('drawNumber', 'token 0')]
      if (text.includes('NAD'))
        return [config('planGrid', 'token 0', 'datum'), config('planGrid', 'token 1', 'utmZone')]
      if (text.includes('Sensor 1')) return [config('sensorNumber'), road()]
    }
    if (file.endsWith('/report.ts')) {
      if (text.includes('NOT FOR CONSTRUCTION'))
        return [config('zero'), config('pageCount', 'two digits', 'pageCountPadded')]
      if (text.includes('FD2321'))
        return [unit(1), config('hazardReference', 'token 0'), config('priceYear')]
      if (text.includes('USGS'))
        return [
          r.add('referenceGrid', 'results/domain.json#/dx'),
          config('terrainReference', 'token 0'),
          config('inletReference', 'token 0'),
        ]
      if (text.includes('Checks against FloodNet'))
        return [controls('depthPct'), controls('timeMin'), controls('minimumPct')]
      if (text.includes('12 in')) return v.map(() => unit(1))
      if (text.includes('4 in')) return [unit(0)]
    }
    if (text.includes('183rd')) return [road()]
    if (text.includes('±30%')) return [controls('depthPct')]
    if (text.includes('±15 min')) return [controls('timeMin')]
    if (text.startsWith('Radar ') && text.includes('20%')) {
      const ind = text.includes('−') ? 0 : 2
      return [ui('forcing' + ind, 'study/forcingPct/' + ind, 'absolute')]
    }
    if (text.includes('Share of model area'))
      return v.map((n) =>
        config(n === '0' ? 'zero' : n === '50' ? 'halfScalePercent' : 'fullScalePercent'),
      )
    throw new Error('Unregistered numeric copy in ' + file + ':' + row.line + ' ' + text.slice(0, 100))
  }
  return rows.filter((row) => !technical(row)).map((row) => r.bind(row, keys(row)))
}
