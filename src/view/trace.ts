import type { Storm } from '../model/site.ts'
import { covers, fates, concentration, type Rainprint } from '../model/rainprint.ts'
import type { TraceQuery } from '../model/tracks.ts'
import type { LiveTrace } from '../model/live-trace.ts'
import { row, foot } from './details.ts'
import { count, percent, timeName, type Units } from './format.ts'
import { icon, esc } from './icons.ts'
import { thresholds } from '../model/hydrology.ts'

export type Lens = 'point' | 'blocks' | 'flow'
const colors = ['#ffaf49', '#ffe1a5', '#8fb6c9']
const add = (a: number, b: number) => a + b
const textDistance = (m: number, u: Units) =>
  count(u.metric ? m : m / 0.3048) + (u.metric ? ' m' : ' ft')

export function breakdown(values: number[]) {
  const total = values.reduce(add, 0)
  if (!total) return '<p>No tags reached this selection.</p>'
  return `<div class="mix-line" aria-hidden="true">${values.map((n, i) => `<i style="width:${(n / total) * 100}%;background:${colors[i]}"></i>`).join('')}</div><div class="mix-keys">${values.map((n, i) => `<div><span><i style="background:${colors[i]}"></i>${covers[i]}</span><strong>${percent(n / total, 1)}</strong></div>`).join('')}</div>`
}

export function curve(r: Rainprint) {
  const { curve: values } = concentration(r.footprint.blocks)
  const x = (v: number) => (32 + v * 270).toFixed(2),
    y = (v: number) => (119 - 108 * v).toFixed(2)
  const half = r.footprint.half
  const data = values.map((v) => x(v.area) + ',' + y(v.amount)).join(' ')
  return `<svg viewBox="0 0 324 156" class="curve" role="img" aria-label="Share of exposed water by cumulative source area, with the highest contribution per area first">
  <g fill="none" stroke="#4c677b" stroke-dasharray="2 4"><path d="M32 11 H302 M32 65 H302 M32 119 H302"/><path d="M32 119L302 11"/></g>
  <g font-size="10.5" fill="#b5c7d8" text-anchor="end"><text x="28" y="15">100%</text><text x="28" y="69">50%</text><text x="28" y="123">0%</text></g>
  <g font-size="11" fill="#b5c7d8" text-anchor="middle"><text x="32" y="135">0%</text><text x="167" y="135">50%</text><text x="302" y="135">100%</text><text x="167" y="153">Share of model area</text></g>
  <polyline points="${data} 302,119" fill="#ffad381c" stroke="none"/><polyline points="${data}" fill="none" stroke="#ffba59" stroke-width="2.6"/>
  ${half ? `<path d="M${x(half.area)} 119V${y(half.amount)}" stroke="#ffce7e" stroke-dasharray="3 3"/><circle cx="${x(half.area)}" cy="${y(half.amount)}" r="4.2" fill="#fff" stroke="#734820" stroke-width="1.5"/>` : ''}
 </svg>`
}

// Each band has the same vertical scale at both ends. Ordering is fixed by
// surface and final fate, so two storms can be compared without re-sorting.
export function sankey(r: Rainprint, u: Units) {
  const { matrix, totals } = r.ledger
  const supply = matrix.map((row) => row.reduce(add, 0))
  const total = totals.reduce(add, 0)
  if (!total) return '<p>No rain for this run.</p>'
  const compact = ['Roofs', 'Paving', 'Pervious'],
    atEnd = ['Surface', 'Storage¹', 'Sewer', 'Off map']
  const scale = 144 / total
  let bands = '',
    labels = ''
  const positions = (values: number[], left: boolean) => {
    let top = 11
    const gap = 76 / (values.length - 1)
    return values.map((v, i) => {
      const y = top,
        h = v * scale
      top += h + gap
      const xx = left ? 63 : 255,
        tx = left ? 57 : 267,
        mid = y + h / 2
      labels += `<rect x="${xx}" y="${y}" width="6" height="${Math.max(0.15, h)}" fill="${left ? colors[i] : '#71d1f8'}"/>
       <g text-anchor="${left ? 'end' : 'start'}"><text x="${tx}" y="${mid - 2}" fill="#eaf5ff" font-size="11.4">${left ? compact[i] : atEnd[i]}</text>
       <text x="${tx}" y="${mid + 12}" fill="${left ? colors[i] : '#a7dff9'}" font-size="11.4" font-weight="600">${percent(v / total, 1)}</text></g>`
      return y
    })
  }
  const a = positions(supply, true),
    b = positions(totals, false)
  matrix.forEach((values, i) =>
    values.forEach((v, j) => {
      if (!v) return
      const y = a[i],
        z = b[j],
        h = v * scale
      bands += `<path d="M69 ${y} C156 ${y} 168 ${z} 255 ${z} L255 ${z + h} C168 ${z + h} 156 ${y + h} 69 ${y + h}Z" fill="${colors[i]}" fill-opacity=".62"><title>${covers[i]} to ${fates[j]} · ${u.v(v)}</title></path>`
      a[i] += h
      b[j] += h
    }),
  )
  return `<svg class="fates" viewBox="-3 -3 334 251" role="img" aria-label="Modelled rain from each source surface and where it ends up. A table follows."><g class="rain-bands">${bands}</g>${labels}</svg>`
}

function rankings(rows: { block: number; value: number }[], unit: (n: number) => string, limit = 4) {
  const max = rows[0]?.value
  if (!max) return ''
  return `<div class="ranked">${rows
    .filter((b) => b.value > 0)
    .slice(0, limit)
    .map(
      (b) =>
        `<button class="rank" data-block="${b.block}" title="Locate approximate tax block ${b.block}"><span>Block ${b.block}</span><span><i style="width:${(b.value / max) * 100}%"></i></span><strong>${unit(b.value)}</strong></button>`,
    )
    .join('')}</div>`
}

export function traceResult(
  s: Storm,
  r: Rainprint | undefined,
  q: TraceQuery,
  lens: Lens,
  u: Units,
  label: string,
  live?: LiveTrace,
  progress?: number,
) {
  const intro = `<div class="section trace-top"><div class="section-heading"><button class="back-link" id="leave-trace">${icon('right', 14)} Sensor replay</button>
 <button class="icon-btn" id="how-trace" aria-label="How rain is traced" title="How rain is traced">${icon('info', 17)}</button></div>
 ${r ? `<div class="picker trace-picker" aria-label="Rainprint analysis">${(['point', 'blocks', 'flow'] as const).map((v, i) => `<button data-lens="${v}" aria-pressed="${lens === v}">${['This spot', 'All blocks', 'Rain fate'][i]}</button>`).join('')}</div>` : ''}</div>`
  let body = ''
  if (lens === 'point' || !r) {
    const n = q.samples
    body = `<div class="section trace-result">
   <div class="overline amber">${icon('trace', 15)} ${esc(label)} · ${timeName(s, q.minute)}</div>
   <h2>Where this water fell</h2>
   ${breakdown(q.byCover)}
   <p class="note">${q.counted ? 'All ' : ''}${count(n)} ${q.counted || live ? 'tags' : 'sampled tags'} within ${textDistance(q.radius, u)} · ${q.dx} m ${live ? 'live grid' : 'replay'}${n < 36 ? ' · Few tags' : ''}</p>
   ${
     n
       ? `<div class="trace-numbers">${row('Contributing blocks', count(q.blocks.length))}${row('Median origin distance', textDistance(q.median!, u), 'Straight line from each source to the selected point.')}</div>
   <div class="section-heading"><h3>Leading sources</h3><span class="note">Share of tags</span></div>
   ${rankings(
     q.blocks.map((b) => ({ block: b.block, value: b.count })),
     (v) => percent(v / n, 1),
     3,
   )}
   <button class="text-cta" id="source-table">See every block${icon('right', 15)}</button>`
       : '<p>Choose a wet street or move the timeline closer to peak flooding.</p>'
   }
   </div>
   <div class="section trace-controls"><button class="secondary" id="live-trace">${progress !== undefined ? 'Stop calculation' : live && r ? 'Restore reference tags' : 'Recalculate in browser'}</button>
   <div role="status" id="trace-status">${progress !== undefined ? 'Tracing · ' + progress + '%' : ''}</div>
   <p class="note">${live ? 'Independent 32 m run · ' + count(live.released) + ' tags · ' + count(live.steps) + ' steps' : 'Independent 32 m grid · Click any flooded area to trace it.'}</p></div>`
  } else if (lens === 'blocks') {
    const h = r.footprint,
      half = h.half
    body = `<div class="section trace-result"><div class="overline amber">ALL BUILDINGS · ${timeName(s, r.minute)}</div>
    <h2>Where floodwater starts</h2>
    ${half ? `<p class="big-finding"><b>${percent(half.area, 1)}</b> of the area supplied <b>${percent(half.amount, 1)}</b> of this water.</p>` : ''}
    <p class="note">Water at least ${u.d(thresholds[1], u.metric ? 1 : 0)} deep next to buildings, at the peak of exposure.</p>
    ${curve(r)}
    ${row('Traced volume', u.v(h.total))}
    <p class="note">Blocks ranked by contribution per area. Amber on the map shows total volume.</p>
   </div><div class="section trace-controls"><h3>Largest contributions</h3>
    ${rankings(
      h.blocks.map((b) => ({ block: b.block, value: b.amount })),
      (v) => u.v(v),
      3,
    )}
    <button class="text-cta" id="source-table">See every block${icon('right', 15)}</button></div>`
  } else {
    body = `<div class="section trace-result"><div class="overline amber">FULL STORM · ALL SURFACES</div>
    <h2>Where the rain went</h2>
    <p class="note">${u.v(r.ledger.totals.reduce(add, 0))} of rain · ${count(r.tags)} tags</p>
    ${sankey(r, u)}
    <p class="note">¹ Storage includes water that soaked into soil. Paving includes streets. Pervious includes rail. The bands show volume at the end of the run.</p>
    <button class="text-cta" id="source-table">See flow volumes${icon('right', 15)}</button>
   </div><div class="section trace-controls">${row('Largest balance gap', percent(r.ledger.largestFraction, 3), 'Largest difference between a tag total and a solver total, as a share of rainfall.')}
   <p class="note">Inlet capture is one-way. The model cannot identify water that rose back out of a sewer.</p></div>`
  }
  return (
    intro +
    body +
    `<div class="section action trace-end"><button class="primary green-btn" data-open="fix">Design a fix${icon('arrow', 17)}</button></div>`
  )
}
export function traceTable(r: Rainprint | undefined, q: TraceQuery, lens: Lens, u: Units) {
  if (lens === 'flow' && r) {
    return `<p>All rain, from the first drop to the end of the run. Each group covers one source surface. Volumes in ${u.volume}.</p><div class="table-scroll"><table><thead><tr><th>Source</th>${fates.map((f) => `<th>${f}</th>`).join('')}</tr></thead>
  <tbody>${r.ledger.matrix.map((row, i) => `<tr><th>${covers[i]}</th>${row.map((v, j) => `<td data-fate="${fates[j]}">${u.v(v).split(' ')[0]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  }
  const all = lens === 'blocks' && r
  return (
    '<p>Select a block to locate it on the map. Block boundaries approximate the influence area of the nearest tax-lot points.</p>' +
    (all
      ? rankings(
          all.footprint.blocks.map((b) => ({ block: b.block, value: b.amount })),
          (v) => u.v(v),
          Infinity,
        )
      : rankings(
          q.blocks.map((b) => ({ block: b.block, value: b.count })),
          (v) => percent(v / q.samples, 2),
          Infinity,
        ))
  )
}
export function traceHelp(r?: Rainprint) {
  return `<p>We label equal volumes of rain as they fall. Each tag moves with water crossing the model’s cell boundaries and can leave through a drain or the soil.</p>
 <p>Amber paths connect sampled positions through time. Straight links between samples can cross a building or street. Dots move toward the dashed search area at an illustrative speed. The warmest blocks contributed most. The search radius expands in sparse water. It can include nearby puddles.</p>
 <p>At each sensor’s selected peak, the archive counts all tags in the circle. Other map selections use a sample. The drawn paths favor longer trips. The All blocks analysis uses every tag in deep water beside buildings at peak exposure across the model.</p>
 <p>These are model estimates. Test a project with a new simulation. Water may take a different route after construction.</p>
 ${r ? row('Reference tags', count(r.tags)) + row('Volume per tag', uShort(r.unit)) : ''}
 ${foot('Read the method', 'docs/METHODS.md')}`
}
function uShort(v: number) {
  return v.toPrecision(3) + ' m³'
}
