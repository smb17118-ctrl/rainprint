/** Small multiples use one depth scale per storm. Both the report and the
 * interactive overview draw from the same withheld or calibrated profiles. */
import type { Study } from '../../scripts/observational.ts'
import type { Storm } from '../model/site.ts'
import { INCH } from '../model/hydrology.ts'
import { tolerances } from '../model/protocol.ts'
import { Units, percent } from './format.ts'
import { esc } from './icons.ts'

const width = 226,
  height = 99
const ink = '#edf6fa',
  blue = '#51d1ff',
  muted = '#b2c5d1',
  amber = '#ffca83'
const pos = (n: number) => String(+n.toFixed(2))

export function profiles(study: Study, storms: Storm[], mode: 'withheld' | 'calibrated', u: Units) {
  const pairs = mode === 'withheld' ? study.held.pairs : study.calibration.pairs
  return study.folds.map((fold) => {
    const s = storms.find((s) => s.id === fold.heldOut)!
    const h = fold[mode].depth
    const duration = s.rain.length
    const peaks = [
      ...h.map((arr) => Math.max(...arr)),
      ...s.observations.map((o) => (o?.peakIn ?? 0) * INCH),
    ]
    const step = u.metric ? 20 : 10
    const ceiling = Math.max(step, step * Math.ceil(u.depth(Math.max(...peaks)) / step))
    const scale = ceiling + ' ' + u.height
    const xy = (minutes: number, m: number) =>
      pos(9 + (208 * minutes) / duration) + ' ' + pos(68 - (u.depth(m) / ceiling) * 58)
    const cells = h.map((series, k) => {
      const pair = pairs.find((p) => p.storm === s.id && p.sensor === k)
      const observed = s.observations[k]
      if (Boolean(pair) !== Boolean(observed) || series.length !== duration + 1)
        throw new Error('Inconsistent station support')
      const predicted = series.map((m, t) => (t ? 'L' : 'M') + xy(t, m)).join('')
      const measured = observed?.depthIn
        .map(
          (d, i) =>
            (i && observed.seconds[i] - observed.seconds[i - 1] <= 300 ? 'L' : 'M') +
            xy(observed.seconds[i] / 60, d * INCH),
        )
        .join('')
      const obs = observed ? u.depth(observed.peakIn * INCH).toFixed(2) : 'No data'
      const model = u.depth(Math.max(...series)).toFixed(2)
      const delta = pair ? (pair.relative > 0 ? '+' : '') + percent(pair.relative, 1) : '—'
      const color = pair && !pair.depthTarget ? amber : muted
      const name = study.sensors[k]
      const description =
        s.id +
        ' · ' +
        name +
        '. ' +
        (observed ? 'FloodNet ' + obs + ' ' + u.height : 'No recorded profile') +
        '. Model ' +
        model +
        ' ' +
        u.height +
        '.' +
        (pair ? ' Peak error ' + delta + '.' : ' Excluded from scoring.')
      const drawing = `<rect width="${width}" height="${height}" rx="7" fill="#12232f"/>
      <path d="M9 39H217M9 68H217" stroke="#314655" stroke-dasharray="3 3"/>
      <path d="${predicted}" fill="none" stroke="${blue}" stroke-width="2.35" stroke-linejoin="round"/>
      ${measured ? `<path d="${measured}" fill="none" stroke="${ink}" stroke-dasharray="4 3" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      <g font-size="15" font-family="Consolas,monospace">
        <text x="9" y="90" fill="${ink}">${obs}</text>
        <text x="87" y="90" fill="${blue}">${model}</text>
        <text x="216" y="90" fill="${color}" text-anchor="end">${delta}</text>
      </g>`
      return { description, drawing, name, k, scored: !!pair }
    })
    return { id: s.id, duration, scale, cells }
  })
}

export function profileGrid(study: Study, storms: Storm[], mode: 'withheld' | 'calibrated', u: Units) {
  const rows = profiles(study, storms, mode, u)
  return `<section class="profile-grid">
   <div class="profile-key"><span>FloodNet</span><span>Model</span><span>Peak error</span><small>Amber · outside ±${percent(tolerances.relativePeak)}</small></div>
   <div class="profile-head"><span>Storm</span>${study.sensors.map((n) => '<span>' + esc(n) + '</span>').join('')}</div>
   ${rows
     .map(
       (row) => `<div class="profile-row">
     <div><b>${row.id}</b><span>${row.duration} min</span><span>Up to ${row.scale}</span></div>
     ${row.cells
       .map(
         (
           c,
         ) => `<button data-profile="${row.id}" data-station="${c.k}" aria-label="${esc('Open ' + c.description)}"><span>${esc(c.name)}</span>
      <svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${c.drawing}</svg></button>`,
       )
       .join('')}
    </div>`,
     )
     .join('')}
   <p>Each row shares a time and depth scale. Peak depths are in ${u.metric ? 'centimeters' : 'inches'}. Error is relative to the FloodNet peak. Select a chart to inspect it.</p>
  </section>`
}

export function profileFigure(study: Study, storms: Storm[]) {
  const u = new Units()
  const rows = profiles(study, storms, 'withheld', u)
  const x = (j: number) => 157 + j * (width + 10)
  const w = x(study.sensors.length) + 14
  const h = 155 + rows.length * (height + 10)
  const label = (x: number, y: number, content: string, color = muted, size = 15, center = false) =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${center ? 'middle' : 'start'}">${esc(content)}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Measured and withheld flood hydrographs for Hollis, Queens">
  <title>Held-out flood depths by date and street sensor</title>
  <rect width="${w}" height="${h}" fill="#09131e" rx="14"/>
  <g font-family="Inter,Arial,sans-serif">
   ${label(24, 38, 'Hollis   /   Held-out storms', ink, 24)}
   ${label(24, 68, 'Peak depth, inches')}
   ${label(210, 68, 'FloodNet (dashed)', ink)}
   ${label(371, 68, 'Model (solid)', blue)}
   ${label(506, 68, 'Signed peak error')}
   ${label(682, 68, 'Amber means outside ±' + percent(tolerances.relativePeak), amber)}
   ${study.sensors.map((site, k) => label(x(k) + width / 2, 106, site, ink, 15, true)).join('')}
   ${rows
     .map(
       (row, j) => `<g transform="translate(0 ${120 + j * (height + 10)})">
    ${label(24, 33, row.id, ink, 17)}${label(24, 56, row.duration + ' min')}${label(24, 78, 'Up to ' + row.scale)}
    ${row.cells.map((c) => `<g transform="translate(${x(c.k)} 0)"><title>${esc(c.description)}</title>${c.drawing}</g>`).join('')}</g>`,
     )
     .join('')}
   ${label(24, h - 17, 'Depth scale varies by storm. Each panel spans the full window. Missing observations are excluded from scores.')}
  </g></svg>\n`.replace(/[ \t]+$/gm, '')
}
