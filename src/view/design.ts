import { budgetRows, lowerOption, phaseEffect, sensorOption } from '../model/budget-rows.ts'
import { priceStudy } from './price-study.ts'
import { acrossWindow } from './window.ts'
import { budgetPlot } from './budget-plot.ts'
import { distribution } from './distribution.ts'
import { icon, esc } from './icons.ts'
import { count, percent, dateName, shortMoney, signedMoney, money, type Units } from './format.ts'
import { foot, row } from './details.ts'
import { names, kinds, context, type Estimate, type Plan } from '../model/practices.ts'
import { avoided, lossChange, type Triple } from '../model/impact.ts'
import type { Drawing } from '../model/paint.ts'
import type { Replay, DesignAssets } from '../data.ts'
import type { TrialResult } from '../live.ts'
import type { Key } from '../model/portfolios.ts'
import type { Suite } from '../model/summary.ts'
import type { Step } from '../model/optimize.ts'
import { thresholds, INCH } from '../model/hydrology.ts'
import type { Storm } from '../model/site.ts'
import P from '../model/parameters.json' with { type: 'json' }

export type DesignMode = 'auto' | 'paint' | 'drains'
export type Pair = {
  before: Replay['run'] | TrialResult
  after: Replay['run'] | TrialResult
  frameA: Replay['frames']
  frameB: Replay['frames']
  plan: Plan
  cost: Estimate
  title: string
  mode: 'Reference' | 'GPU' | 'Worker'
  key?: Key
  steps?: Step[]
}
const range = (a: Triple) => signedMoney(a[0]) + ' – ' + signedMoney(a[2])
const priceNote = '<p class="basis">Money is planning-level, order of magnitude.</p>'
export function chooser(mode: DesignMode, canAuto: boolean) {
  const modes: DesignMode[] = canAuto ? ['auto', 'paint', 'drains'] : ['paint', 'drains']
  return `<div class="section mode-bar"><div class="picker tool-picker" aria-label="Design tools">${modes.map((m) => `<button data-tool="${m}" aria-pressed="${m === mode}">${m === 'auto' ? 'Auto-design' : m === 'paint' ? 'Paint' : 'Drainage'}</button>`).join('')}</div></div>`
}
export const working = (
  status: string,
) => `<div class="section calculating"><div class="overline green">IN PROGRESS</div><h2>Calculating the change</h2>
 <p id="design-progress" role="status">${esc(status)}</p><progress id="design-meter" max="100"></progress>
 <button id="stop-design" class="secondary">Stop calculation</button></div>`

export function designHome(data: DesignAssets, available: Key[], u: Units, budget: number) {
  const { plans, placements } = data
  const focus = plans.options.find((o) => o.id === 'showcase')!
  const cap = focus.cost.capital[1]
  const equal = plans.options.find((o) => o.id === 'grey')!.cost.capital[1]
  return `<div class="section design-top">
   <div class="overline green">${icon('fix', 16)} RAINPRINT DESIGN</div>
   <h2>Where can storage help?</h2>
   <p>Use the May storm to pick sites. Compare the same works under any available storm.</p>
   <div class="section-heading"><h3>Surface &amp; roof plan</h3><button class="icon-btn" id="what-design" aria-label="How auto-design works" title="How auto-design works">${icon('info', 16)}</button></div>
   ${row('Budget ceiling', shortMoney(P.optimization.budgets.value[1]))}
   ${row('Proposed storage', u.v(focus.cost.storage))}
   ${row('Blocks with work', count(focus.cost.blocks))}
   <button id="auto-design" class="primary green-btn" data-plan="showcase" ${available.includes('showcase') ? '' : 'disabled'}>${icon('fix', 17)} Auto-design · ${shortMoney(cap)} ${icon('arrow', 17)}</button>
   <div class="side-actions"><button data-plan="starter" class="secondary" ${available.includes('starter') ? '' : 'disabled'}>${shortMoney(plans.options[0].cost.capital[1])} plan</button><button data-plan="grey" class="secondary" ${available.includes('grey') ? '' : 'disabled'}>Sewer · ${shortMoney(equal)}</button></div>
   <p class="note">Precomputed reference runs · ${plans.dx} m search</p>
   <button class="text-cta" id="compare-design">Compare plans and see the cost curve ${icon('right', 15)}</button>
   ${priceNote}
   </div>
   <div class="section quick-search"><div class="section-heading"><h3>Quick search</h3><strong id="budget-output">${shortMoney(budget)}</strong></div>
   <input type="range" id="live-budget" min="${P.optimization.increment.value}" max="${P.optimization.budgets.value[1]}" step="${P.optimization.increment.value}" value="${budget}" aria-label="Quick search budget in US dollars">
   <button id="quick" class="secondary">Optimize in this browser</button>
   <p class="note">Start new trials for up to ${P.optimization.short.value} s, then finish the last solve. The ${plans.dx} m screen tests the selected storm.</p></div>`
}

export function drawingControls(d: Drawing, u: Units, e: Estimate) {
  const k = d.brush
  const ready = k !== 'pan' && k !== 'erase'
  const action =
    k === 'pan'
      ? 'Drag to move the map. Select a practice to paint.'
      : k === 'erase'
        ? 'Drag across bright green cells to remove them.'
        : context[k]
  return `<div class="section paint-tools">
    <div class="section-heading"><h3>Paint a project</h3>${d.length ? `<span class="draft-price" aria-live="polite">${shortMoney(e.capital[1])}</span>` : ''}<button class="icon-btn" id="what-design" aria-label="Eligibility and sizing" title="Eligibility and sizing">${icon('info', 16)}</button></div>
    <select aria-label="Intervention" id="brush">${kinds.map((t) => `<option value="${t}" ${k === t ? 'selected' : ''}>${names[t]}</option>`).join('')}${ready ? '' : `<option value="${k}" selected>${k === 'pan' ? 'Pan map' : 'Erase works'}</option>`}</select>
    <div class="side-actions paint-actions"><button data-brush="pan" aria-pressed="${k === 'pan'}">Pan</button><button data-brush="erase" aria-pressed="${k === 'erase'}">Erase</button><button id="undo" ${d.undoable ? '' : 'disabled'}>Undo</button><button id="clear-paint" ${d.length ? '' : 'disabled'}>Clear</button></div>
    <p class="note">${action}</p>
    ${ready ? `<p class="paint-tip">Drag over mint cells. Bright green marks your selection.</p>${row('Indicative cost', money(P.practice[k].capital.value[1] * (u.metric ? 1 : k === 'sewer' ? 0.3048 : 0.3048 ** 2)) + ' / ' + (u.metric ? (k === 'sewer' ? 'm' : 'm²') : k === 'sewer' ? 'ft' : 'ft²'))}` : ''}
    <div class="section-heading"><h3>Brush radius</h3><div class="sizes">${[4, 12, 24].map((r) => `<button data-radius="${r}" aria-pressed="${d.radius === r}">${u.lengthSmall(r)}</button>`).join('')}</div></div>
    </div><div class="section design-summary">
    <div class="section-heading"><h3>Current plan</h3><strong id="paint-cost">${shortMoney(e.capital[1])}</strong></div>
    ${row('Capital range', range(e.capital))}
    ${row('Storage', u.v(e.storage))}
    ${e.conveyance ? row('Capacity', flow(e.conveyance, u)) : ''}
    <button class="primary green-btn" id="test-paint" ${d.length ? '' : 'disabled'}>${icon('play', 17)} Test this plan</button>
    <button id="paint-costs" class="text-cta" ${d.length ? '' : 'disabled'}>Quantities and annual care${icon('right', 15)}</button>
    <p class="note">Uses a pair of live 32 m runs. With a practice selected, press Enter on the map to paint at the center.</p>${priceNote}
    </div>`
}
export const flow = (q: number, u: Units) =>
  u.metric ? q.toFixed(2) + ' m³/s' : (q / 0.028316846592).toFixed(1) + ' ft³/s'
export function costTable(e: Estimate, u: Units) {
  return `<p>Storage is additional capacity under the design assumptions. Confirm actual capture, soil, load-bearing capacity, permits and a safe outlet.</p>
  ${row('Typical capital', money(e.capital[1]))}${row('Capital range', range(e.capital))}
  ${row('Annual care', money(e.maintenance[1]))}${row('Annual range', range(e.maintenance))}
  ${row('Storage', u.v(e.storage))}
  ${row('Planted area', u.surface(e.vegetated))}${row('Porous paving', u.surface(e.permeable))}
  ${e.lines
    .map(
      (l) => `<section class="money-group"><h3>${names[l.kind]}</h3><p>${context[l.kind]}</p>
   ${row('Quantity', l.kind === 'sewer' ? u.lengthSmall(l.quantity) : u.surface(l.quantity))}
   ${row('Capital', money(l.capital[1]))}${row('Annual care', money(l.maintenance[1]))}
   ${l.kind === 'sewer' ? row('Extra trunk flow', flow(l.conveyance, u)) : row('Storage', u.v(l.storage)) + row('Assumed drawdown', +l.hours.toFixed(1) + ' h')}
   </section>`,
    )
    .join('')}${priceNote}${foot('Cost basis', 'docs/COSTS.md')}`
}
export function groupSelect(data: DesignAssets, ids: Key[], active?: Key) {
  return `<div class="picker comparison-picker" aria-label="Change selected plan">${data.plans.options.map((o) => `<button data-plan="${o.id}" aria-pressed="${o.id === active}" ${ids.includes(o.id) ? '' : 'disabled'}>${o.id === 'grey' ? 'Sewer' : shortMoney(o.cost.capital[1]) + ' plan'}</button>`).join('')}</div>`
}
const compareLine = (label: string, a: number, b: number, fmt: (v: number) => string, shade = true) =>
  `<div class="compare-line"><span>${label}</span><span>${fmt(a)}</span><strong class="${!shade || fmt(a) === fmt(b) ? '' : b < a ? 'good' : b > a ? 'warn' : ''}">${fmt(b)}</strong></div>`

export function pairPanel(pair: Pair, k: number, u: Units, data: DesignAssets | undefined, ids: Key[]) {
  const { before: a, after: b, cost: e } = pair
  const diff = a.kpi.harmful - b.kpi.harmful
  const extra = a.impact && b.impact ? avoided(a.impact.damage, b.impact.damage) : null
  const step = a.impact && b.impact ? lossChange(a.impact, b.impact)[1] : null
  const delta = diff > 0 ? 'less' : diff < 0 ? 'more' : 'no change in'
  return `<div class="section pair-summary">
   <div class="overline green">${pair.mode === 'Reference' ? 'SAVED PLAN' : 'LIVE ' + pair.mode.toUpperCase()} · ${a.dx} M GRID</div>
   <h2>${esc(pair.title)}</h2>
   ${pair.key && data ? groupSelect(data, ids, pair.key) : ''}
   <div class="headline-benefit"><strong class="${diff > 0 ? 'good' : diff < 0 ? 'warn' : ''}">${a.kpi.harmful ? percent(Math.abs(diff) / a.kpi.harmful, 2) : '—'}</strong><span>${delta} deep water<br>beside buildings</span></div>
   <div class="compare-line compare-head"><button data-help="impact" title="How impacts are counted">Peak exposure ${icon('info', 14)}</button><span>Before</span><span>After</span></div>
   ${compareLine('Sensor peak', a.deepest[k], b.deepest[k], (h) => u.d(h, 2))}
   ${compareLine('Homes at ' + u.d(thresholds[1], u.metric ? 1 : 0) + '+', a.kpi.residential, b.kpi.residential, count)}
   ${compareLine('Below-grade risk', a.kpi.basements, b.kpi.basements, count)}
   ${compareLine('Peak flood area', a.kpi.area, b.kpi.area, (x) => u.a(x))}
   ${compareLine('Road length', a.kpi.street, b.kpi.street, (x) => u.l(x))}
   ${extra ? row('Damage avoided', signedMoney(extra[1]), 'Difference in direct loss at the middle entry assumption.') : ''}
   ${step?.contactLarger ? '<p class="entry-alert">The assumed opening height drives this estimate. See the loss breakdown below.</p>' : ''}
   <button class="text-cta" id="impact-detail">All thresholds and hazards${icon('right', 15)}</button>
   <button id="open-report">${icon('file', 17)} Report and exports</button>
   </div><div class="section design-summary">
   <div class="section-heading"><h3>Project cost</h3><strong>${shortMoney(e.capital[1])}</strong></div>
   ${row('Capital range', range(e.capital))}
   ${row(e.conveyance ? 'Extra trunk flow' : 'Storage', e.conveyance ? flow(e.conveyance, u) : u.v(e.storage))}
   <div class="side-actions"><button class="secondary" id="paint-costs">Quantities</button><button class="secondary" id="fit-plan">Locate works</button></div>
   ${pair.key ? '<button class="text-cta" id="compare-design">Compare at equal cost' + icon('right', 15) + '</button>' : ''}
   ${pair.steps?.length && !pair.key ? '<button id="quick-details" class="text-cta">Search steps ' + icon('right', 15) + '</button>' : ''}
   <button class="text-cta" id="end-pair">${pair.key ? 'Back to design' : 'Return to tools'} ${icon('right', 15)}</button>
   ${priceNote}
   </div>`
}
export function allImpacts(pair: Pair, u: Units) {
  const { before: a, after: b } = pair
  const x = a.impact,
    y = b.impact
  const saved = x && y ? avoided(x.damage, y.damage) : null
  return `<div class="compare-line compare-head"><span>Buildings</span><span>Before</span><span>After</span></div>
 ${thresholds.map((t, i) => compareLine(u.d(t, u.metric ? 1 : 0) + '+', a.kpi.affected[i], b.kpi.affected[i], count)).join('')}
 <p>Use Highlight changes on the map to compare depths at the current time. Cyan shows less water with the plan. Orange shows more. The map filters small differences between rounded frames. Building counts use full numerical peaks.</p>
 <p>Homes are main residential buildings. Below-grade risk requires a below-grade basement code and deep exterior water. No indoor depth was measured.</p>
 ${
   y?.paired
     ? `<h3>Which buildings changed?</h3>
 <p>Compare the same buildings at ${u.d(thresholds[1], u.metric ? 1 : 0)} of water outside. The totals above can hide changes in both directions.</p>
 <div class="compare-line compare-head"><span>At this depth</span><span>Residential</span><span>Below grade</span></div>
 ${compareLine('Fell below', y.paired.residential.dropped, y.paired.basements.dropped, count, false)}
 ${compareLine('Newly reached', y.paired.residential.added, y.paired.basements.added, count, false)}
 ${compareLine('Still reached', y.paired.residential.persistent, y.paired.basements.persistent, count, false)}
 <p>Below-grade buildings are a subset of residential buildings. Small changes near the threshold can move a building between groups.</p>
 <section id="peak-shifts"><h3>How much did water levels change?</h3>
 <p>Count each residential building once per row, even if it stayed above or below the threshold. Compare the peak outside each building in the two runs.</p>
 <div class="compare-line compare-head"><span>At least</span><span>Lower</span><span>Higher</span></div>
 ${y.paired.changes.map((c) => compareLine(u.d(c.inch * INCH, u.metric ? 2 : 1), c.down, c.up, count, false)).join('')}
 <p>Rows overlap. Small modeled changes can fall well within the error at street sensors. These counts say nothing about who lives there or whether water went inside.</p></section>`
     : ''
 }
 ${
   x && y
     ? `<h3>Hazard area</h3><p>Highest hazard rating per wet cell from depth, speed and an urban debris allowance, sampled each minute. Even a shallow film can count as Low. A shrinking class may mean water shifted to a higher class.</p>
 ${['Low', 'Moderate', 'Significant', 'Extreme'].map((s, i) => compareLine(s, x.hazard[i], y.hazard[i], (v) => u.a(v), false)).join('')}
 <h3>Direct loss estimates</h3>${compareLine('Middle case', x.damage[1], y.damage[1], shortMoney)}
 ${row('Avoided', signedMoney(saved![1]))}${row('Sensitivity range', range(saved!))}
 <section id="loss-split"><h3>What drives the estimate?</h3>
 <p>The loss curve jumps as soon as water rises above an assumed opening. <b>Entry</b> is the net effect of crossing that height. <b>Depth</b> is the rest of the change. Add the columns to get estimated savings at each height.</p>
 <div class="compare-line compare-head"><span>Opening</span><span>Entry</span><span>Depth</span></div>
 ${lossChange(x, y)
   .map((r) =>
     compareLine(u.d(r.inch * INCH, u.metric ? 2 : 0), r.contact, r.depth, signedMoney, false),
   )
   .join('')}
 <p>Displayed amounts are rounded. A negative amount adds to losses. Even a tiny level change can cause a large jump. Check actual opening heights before relying on these estimates.</p></section>${priceNote}
 ${foot('Loss assumptions', 'docs/ECONOMICS.md')}`
     : ''
 }
 <p>Exposure volume counts the full depth next to buildings where it reaches ${u.d(thresholds[1], u.metric ? 1 : 0)}. Each scenario uses its own minute of maximum exposure.</p>`
}
export function designHelp() {
  return `<p>Amber blocks tell us where water started. To choose sites, we also count the blocks that the same water crossed. Each practice has a separate land-cover screen, storage allowance and price.</p>
 <p>In each investment round the optimiser tries different rankings, then runs the storm again. It accepts the best positive reduction in deep water beside buildings per dollar. It can miss a better combination.</p>
 <p>A quick search uses the selected storm and the May priorities. A saved design uses the May storm for selection and is tested unchanged on the other storms.</p>
 <p>The sewer alternative assumes extra downstream capacity. The intake rate at a blocked grate still limits capture. All options need surveys, permits and maintenance.</p>
 ${foot('Search protocol', 'docs/OPTIMIZATION.md')} ${foot('Eligibility and costs', 'docs/COSTS.md')}`
}

export function costCurve(baseline: number, steps: Step[], u: Units) {
  const line = [{ cost: 0, harmful: baseline }, ...steps.filter((s) => !!s.winner)]
  const max = Math.max(1, line.at(-1)!.cost)
  const gain = Math.max(1, baseline - line.at(-1)!.harmful)
  const x = (v: number) => 8 + (v / max) * 360
  const y = (v: number) => 109 - ((baseline - v) / gain) * 97
  return `<div class="invest-curve"><div><span>Less deep water beside buildings</span><strong>${u.v(baseline - line.at(-1)!.harmful)}</strong></div>
 <svg role="img" aria-label="Avoided volume at each accepted investment" viewBox="0 0 376 119">
 ${[12, 60.5, 109].map((v) => `<path d="M8 ${v}H368" stroke="#385060"/>`).join('')}
 <path d="${line.map((s, i) => (i ? 'L' : 'M') + x(s.cost) + ' ' + y(s.harmful)).join(' ')}" fill="none" stroke="#73e9ae" stroke-width="2"/>
 ${line.map((s) => `<circle cx="${x(s.cost)}" cy="${y(s.harmful)}" r="3.5" fill="#73e9ae"><title>${money(s.cost)} · ${u.v(baseline - s.harmful)} less</title></circle>`).join('')}</svg>
 <div><span>$0</span><span>Typical capital</span><span>${shortMoney(max)}</span></div></div>
 <details class="step-table"><summary>Accepted investments · ${line.length - 1}</summary>
 <table class="readings"><thead><tr><th>Capital</th><th>Water avoided</th><th>Trials</th></tr></thead><tbody>
 ${steps
   .filter((s) => s.winner)
   .map(
     (s) =>
       `<tr><td>${shortMoney(s.cost)}</td><td>${u.v(baseline - s.harmful)}</td><td>${s.trials.length}</td></tr>`,
   )
   .join('')}</tbody></table></details>`
}
export function designComparison(
  data: DesignAssets,
  suite: Suite | null,
  storm: Storm,
  u: Units,
  k: number,
  sensor: string,
) {
  const { plans, placements: r } = data
  const { id } = storm
  const reading = storm.observations[k]
  const option = (name: Key) => plans.options.find((o) => o.id === name)!
  const a = option('showcase')
  const b = option('grey')
  const pick = (key: Key | 'base') => suite?.models.find((s) => s.storm === id && s.plan === key)
  const base = pick('base'),
    surface = pick('showcase'),
    pipe = pick('grey')
  const volume = (v: number) => (v < 0 ? '−' + u.v(-v) : u.v(v))
  const depth = (h: number) => u.d(h, 2)
  const street =
    base && surface && pipe
      ? sensorOption(base.deepest[k], surface.deepest[k], pipe.deepest[k], depth, reading?.peakIn)
      : ''
  const threshold = [
    base && surface && lossChange(base.impact, surface.impact)[1].contactLarger ? 'surface' : '',
    base && pipe && lossChange(base.impact, pipe.impact)[1].contactLarger ? 'sewer' : '',
  ].filter(Boolean)
  const entry = threshold.length === 1 ? 'the ' + threshold[0] + ' plan' : 'both plans'
  const matched = suite ? budgetRows(suite) : []
  const phase = suite && phaseEffect(suite, id)
  const first = option('starter').cost.capital[1]
  const full = a.cost.capital[1]
  const phased = phase
    ? `<details class="phase-study">
    <summary>What does the ${shortMoney(first)} starter buy?</summary>
    <p><b>${esc(dateName(storm))}</b> · Peak volume of deep water beside buildings. The full plan keeps every starter site. We simulated each stage separately.</p>
    <table class="readings"><thead><tr><th>Work</th><th>Capital</th><th>Water avoided</th></tr></thead>
    <tbody>
    <tr><th scope="row">Starter</th><td>${shortMoney(first)}</td><td>${volume(phase.first)}</td></tr>
    <tr><th scope="row">Expansion</th><td>${shortMoney(full - first)}</td><td>${volume(phase.added)}</td></tr>
    <tr><th scope="row">Full plan</th><td>${shortMoney(full)}</td><td>${volume(phase.total)}</td></tr>
    </tbody></table>
    <p>${phase.share === null ? '' : 'The starter accounts for ' + percent(phase.share, 1) + ' of the modeled reduction. '}Expansion is the added change from the starter to the full plan. Negative values mean more water. Totals use unrounded values.</p>
    ${foot('Compare the stages across storms', 'docs/DESIGN_RESULTS.md#what-does-the-first-stage-buy')}
    </details>`
    : ''
  const study = matched.length
    ? `<details class="budget-study">
    <summary>Compare equal budgets across storms</summary>
    <p>Both plans cost ${shortMoney(a.cost.capital[1])} up front. The bars compare deep water beside buildings at each run’s worst minute. Positive numbers mean less water than the baseline.</p>
    ${budgetPlot(matched, u.metric, true)}
    <p>The May storm guided site selection. The upper bar shows the surface and roof plan. The lower bar assumes spare sewer capacity downstream. Annual costs differ. Small differences may reverse with better data.</p>
    ${foot('See the paired building counts', 'docs/DESIGN_RESULTS.md')}
    </details>`
    : ''
  const timing = base && surface && pipe ? acrossWindow(base, surface, pipe, u) : null
  const prices =
    base && surface && pipe
      ? priceStudy(
          base.kpi.harmful - surface.kpi.harmful,
          base.kpi.harmful - pipe.kpi.harmful,
          a.cost,
          b.cost,
          u,
        )
      : ''
  const equal =
    base && surface && pipe && timing
      ? `<h3>${esc(dateName(storm))} · ${timing.extension ? base.window.minutes + ' min · ' : ''}${base.dx} m</h3>
 <p>Compare two ${shortMoney(a.cost.capital[1])} plans. Positive savings mean less water or damage. The sewer upgrade assumes spare capacity downstream.</p>
 <div class="budget-choice" data-sensor="${k}">
 ${row(
   'Lower peak volume',
   lowerOption(base.kpi.harmful, surface.kpi.harmful, pipe.kpi.harmful, (x) =>
     u.v(base.kpi.harmful - x),
   ),
   'Compare the volume of deep water beside buildings at the worst minute of each run.',
 )}
 ${timing.marker}
 ${row('Lower peak at the sensor', street)}
 <p>${esc(sensor)} · Baseline peak ${depth(base.deepest[k])}.${reading ? ' FloodNet measured ' + depth(reading.peakIn * INCH) + '.' : ' Small differences may reverse with better data.'}</p>
 </div>
 ${street === 'Unresolved' ? '<p class="dry-warning">The baseline stayed dry where FloodNet recorded water. This run cannot show which plan helps at that sensor.</p>' : ''}
 ${timing.notice}
 ${timing.extension}
 <div class="compare-line compare-head"><span>At equal cost</span><span>Surface</span><span>Sewer</span></div>
 ${compareLine('Peak cut', base.kpi.harmful - surface.kpi.harmful, base.kpi.harmful - pipe.kpi.harmful, volume, false)}
 ${compareLine('Sensor peak', surface.deepest[k], pipe.deepest[k], depth, false)}
 ${compareLine('Fewer at risk¹', base.kpi.residential - surface.kpi.residential, base.kpi.residential - pipe.kpi.residential, count, false)}
 ${compareLine('Loss avoided', avoided(base.impact.damage, surface.impact.damage)[1], avoided(base.impact.damage, pipe.impact.damage)[1], signedMoney, false)}
 ${compareLine('Annual care', a.cost.maintenance[1], b.cost.maintenance[1], shortMoney, false)}
 <p>¹ Change in the number of residential buildings with deep exterior water.</p>
 ${threshold.length ? `<p class="loss-warning">For ${entry}, the jump in estimated losses at the assumed entry height outweighs the remaining depth effect. Check actual opening heights before using this estimate.</p>` : ''}
 ${reading && street !== 'Unresolved' ? `<p class="margin-check">The plans differ by ${depth(Math.abs(surface.deepest[k] - pipe.deepest[k]))} at this sensor. The baseline missed the measured peak by ${depth(Math.abs(base.deepest[k] - reading.peakIn * INCH))}. This error gives context but cannot bound the change from a project.</p>` : ''}
 <p>The surface plan adds ${u.surface(a.cost.vegetated)} of planting${a.cost.permeable ? ' and ' + u.surface(a.cost.permeable) + ' of porous paving' : ''}. Cooling and water quality benefits are unpriced.</p>`
      : ''
  return `${equal}${study}${timing?.detail ?? ''}${prices}${phased}<h3>May cost curve · ${plans.dx} m search</h3>
 <p>Each dot is a separate full storm run at the search resolution. Fine-grid results can change sign.</p>
 ${costCurve(plans.baseline, a.steps, u)}
 ${
   r
     ? `<h3>Does placement matter?</h3>
 <p>Each blue dot represents a full storm run with the same quantities placed at random eligible sites. Farther right means a larger reduction on the ${plans.dx} m search grid.</p>
 ${distribution(data.samples, r, u.metric)}
 ${row('Random plans beaten', r.beaten + ' / ' + r.count)}
 ${row('Designed reduction', volume(r.target))}
 ${row('Random median', volume(r.median))}
 ${row('Random mean', volume(r.mean))}
 ${row('Best random', volume(r.best))}
 ${row('Worst random', volume(r.worst))}
 <p>Separately, we tried every affordable combination of ${P.optimization.subset.value} block projects. Greedy selection ${r.fraction === null ? 'had no positive optimum to match.' : 'achieved ' + percent(r.fraction, 1) + ' of the best reduction.'} This narrow test cannot establish a global optimum.</p>${foot('All placement trials', 'results/placements.json')}`
     : ''
 }
 ${priceNote}${foot('Design decisions', 'docs/OPTIMIZATION.md')}`
}
