import type { BudgetRow } from '../model/budget-rows.ts'
import { designNames, usGallonsPerM3 } from './format.ts'
import { esc } from './icons.ts'

/** Both series start at zero and share one signed scale across events.
 * The labels give the actual reductions in the selected units. */
export function budgetPlot(rows: BudgetRow[], metric: boolean, compact = false) {
  if (!rows.length) return ''
  const convert = (value: number) => (metric ? value : value * usGallonsPerM3)
  const print = (value: number) => {
    const x = convert(value)
    const digits = metric ? 1 : 0
    const abs = Math.abs(x).toLocaleString('en-US', {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    })
    return (Number(abs.replaceAll(',', '')) > 0 && x < 0 ? '−' : '') + abs
  }
  const unit = metric ? 'm³' : 'gal'
  const points = rows.flatMap((r) => [r.surface, r.sewer])
  const low = Math.min(0, ...points)
  const high = Math.max(0, ...points)
  const width = compact ? 352 : 492,
    left = compact ? 98 : 122,
    padding = compact ? 11 : 16
  const surface = compact ? 263 : 373,
    sewer = width - padding
  const step = (val: number) => left + ((val - low) / (high - low || 1)) * (compact ? 95 : 155)
  const x0 = step(0)
  const green = '#6be5ad',
    blue = '#6edbff',
    white = '#eff8ff',
    muted = '#b1c5d2'
  const head = 'Reduction in peak volume of deep water beside buildings (' + unit + ')'
  const dateNote = rows.some((r) => r.group !== 'Design storms')
    ? 'Dates identify the start of each simulation in UTC. '
    : ''
  const label = (r: BudgetRow) => designNames[r.id] ?? r.id
  const summary = rows
    .map((r) => label(r) + ', surface ' + print(r.surface) + ', sewer ' + print(r.sewer))
    .join('. ')
  const txt = (
    s: string,
    x: number,
    y: number,
    color = white,
    right = false,
    weight = 500,
    size = 14,
  ) =>
    `<text x="${x}" y="${y}" fill="${color}" text-anchor="${right ? 'end' : 'start'}" font-size="${size}" font-weight="${weight}">${esc(s)}</text>`
  const rect = (value: number, y: number, color: string) =>
    `<rect x="${Math.min(x0, step(value))}" y="${y}" width="${Math.abs(step(value) - x0)}" height="6" rx="1.5" fill="${color}"/>`
  let content =
    txt('Peak volume avoided (' + unit + ')', padding, 27, white, false, 650, compact ? 14 : 16) +
    txt('Surface', surface, 27, green, true, 650) +
    txt('Sewer', sewer, 27, blue, true, 650)
  let y = 39
  let group = ''
  for (const r of rows) {
    if (r.group !== group) {
      group = r.group
      content +=
        `<path d="M${padding} ${y}H${sewer}" stroke="#284355"/>` +
        txt(
          group === 'Design storms' ? group : group + ' · UTC start',
          padding,
          y + 21,
          muted,
          false,
          650,
          13,
        )
      y += 30
    }
    content +=
      txt(label(r), padding, y + 21) +
      `<path d="M${x0} ${y}v32" stroke="#90a6b3"/>` +
      rect(r.surface, y + 8, green) +
      rect(r.sewer, y + 18, blue) +
      txt(print(r.surface), surface, y + 21, green, true) +
      txt(print(r.sewer), sewer, y + 21, blue, true)
    y += 34
  }
  const h = y + 12
  return `<svg class="budget-plot" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" role="img" font-family="Arial, sans-serif" aria-label="${esc(head + '. ' + dateNote + summary)}"><title>${esc(head)}</title><desc>${esc(dateNote + summary)}</desc><rect width="${width}" height="${h}" fill="#0b1b28" rx="10"/>${content}</svg>`
}
