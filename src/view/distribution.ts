import { type ComparisonSet } from '../model/portfolios.ts'
import { count, usGallonsPerM3 } from './format.ts'

/** Preserve each horizontal coordinate. Move a point up only to separate
 * overlapping marks. The vertical stacks do not encode another variable. */
export function distribution(samples: number[], result: ComparisonSet, metric: boolean) {
  if (!samples.length || samples.length !== result.count) throw new Error('Missing comparison outcomes')
  const convert = (value: number) => (metric ? value : value * usGallonsPerM3)
  const unit = metric ? 'm³' : 'gal'
  const format = (value: number) => count(convert(value))
  const span = Math.max(
    1,
    convert(Math.max(result.target, result.best)) - Math.min(0, convert(result.worst)),
  )
  const power = 10 ** Math.floor(Math.log10(span / 4))
  const step = power * [1, 2, 2.5, 5, 10].find((f) => f * power >= span / 4)!
  const lower = Math.min(0, Math.floor(convert(Math.min(result.target, result.worst)) / step) * step)
  const upper = Math.max(
    lower + step,
    Math.ceil(convert(Math.max(result.target, result.best)) / step) * step,
  )
  const map = (v: number) => 42 + ((v - lower) / (upper - lower)) * 462
  const x = (v: number) => map(convert(v))
  const placed: number[] = []
  const dots = samples
    .slice()
    .sort((a, b) => a - b)
    .map((value) => {
      const pos = x(value)
      let row = 0
      while (row < placed.length && placed[row] > pos - 8) row++
      placed[row] = pos
      return { pos, row, value }
    })
  const top = 72,
    bottom = top + Math.max(85, placed.length * 8 + 7),
    height = bottom + 69
  const line = (value: number, name: string, color: string, right: boolean) => {
    const a = x(value)
    const fit = right === result.target >= result.median ? 385 : 161
    return `<g fill="${color}">
      <text x="${fit}" y="30" font-size="20" font-weight="600">${name}</text>
      <text x="${fit}" y="53" font-size="21" font-weight="700">${format(value)} ${unit}</text>
      <path fill="none" d="M${fit} 60L${a} 70V${bottom}" stroke="${color}" stroke-width="${right ? 2.4 : 1.8}" stroke-dasharray="${right ? 'none' : '4 4'}"/>
    </g>`
  }
  const ticks = Array.from({ length: 1 + Math.round((upper - lower) / step) }, (_, i) => {
    const n = i * step + lower,
      pos = map(n)
    return `<path d="M${pos} ${top}V${bottom + 5}" stroke="#294455"/>
    <text x="${pos}" y="${bottom + 25}" font-size="19">${count(n)}</text>`
  })
  const caption = `Peak volume avoided (${unit}) · ${result.count} random layouts`
  const alt = `The selected plan saved ${format(result.target)} ${unit} versus a random median of ${format(result.median)} ${unit}. ${result.beaten} of ${result.count} equal-cost alternatives saved less.`
  return `<svg class="placement-plot" role="img" aria-label="${alt}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 546 ${height}">
  <title>${alt}</title>
  <rect width="546" height="${height}" rx="10" fill="#0b1823"/>
  <g font-family="Inter,Arial,sans-serif" fill="#c4d4de" text-anchor="middle" style="font-variant-numeric:tabular-nums">
    ${ticks.join('')}
    <path d="M42 ${bottom}H504" stroke="#7291a5"/>
    ${dots.map((v) => `<circle cx="${v.pos.toFixed(2)}" cy="${bottom - 7 - v.row * 8}" r="3.25" fill="#78d4fa"><title>${format(v.value)} ${unit}</title></circle>`).join('')}
    ${line(result.median, 'Random median', '#ffca80', false)}
    ${line(result.target, 'Selected plan', '#67edb5', true)}
    <text x="273" y="${bottom + 52}" font-size="20">${caption}</text>
  </g></svg>`
}
