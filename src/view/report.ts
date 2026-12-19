import type { Assets } from '../data.ts'
import { live, repo } from '../data.ts'
import { exposureWindow } from '../model/window-exposure.ts'
import { eventWindow } from '../model/event-time.ts'
import type { Storm } from '../model/site.ts'
import { names, type Estimate } from '../model/practices.ts'
import { avoided, lossChange, type Triple } from '../model/impact.ts'
import { lots, drawingID, planCSV, planDXF, planGeoJSON } from '../model/deliverables.ts'
import { INCH, thresholds } from '../model/hydrology.ts'
import P from '../model/parameters.json' with { type: 'json' }
import { esc } from './icons.ts'
import { count, percent, shortMoney, signedMoney, dateName, efficiencyText } from './format.ts'
import { profileFit } from '../model/profile-fit.ts'
import { fieldScope } from '../model/fieldwork.ts'
import { candidateKey } from '../model/protocol.ts'
import type { Pair } from './design.ts'
import { planSheet } from './plan-sheet.ts'
import { gateLine } from './shell.ts'
import css from './report-paper.css?raw'
import logo from '../../public/rainprint.svg?raw'

const qty = (x: number, dp = 1) =>
  x.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })
const amount = (t: Triple) => t.map(shortMoney)
const md = (v: number | null) => (v === null ? '—' : qty(v, 2))
const moneyRange = (t: Triple) => signedMoney(t[0]) + ' to ' + signedMoney(t[2])
const badge = (name: string, value: string, note: string, flag = false) =>
  `<div><span>${name}</span><strong${flag ? ' class="risk"' : ''}>${value}</strong><span>${note}</span></div>`
const table = (head: string[], rows: (string | number)[][], style = '') =>
  `<table class="${style}"><thead><tr>${head.map((v) => '<th scope="col">' + v + '</th>').join('')}</tr></thead><tbody>${rows.map(([name, ...row]) => `<tr${name === 'Total' ? ' class="total"' : ''}><th scope="row">${name}</th>${row.map((n) => '<td>' + n + '</td>').join('')}</tr>`).join('')}</tbody></table>`
const strip = (name: string, id: string, num: number, body: string) =>
  `<article class="sheet p${num}"><header><b>${logo.replace('#63daff', '#005e64')} Rainprint</b><span>${esc(name)}</span><p>${id}</p></header>
 <div class="paper-body">${body}</div>
 <footer><span>Hollis, Queens &nbsp; / &nbsp; Stormwater planning</span><strong>PRELIMINARY · NOT FOR CONSTRUCTION</strong><span>0${num} &nbsp; / &nbsp; 05</span></footer></article>`
const basis = 'USD estimates are planning-level, order of magnitude.'
const link = (path: string, text: string) => `<a href="${repo}/blob/main/docs/${path}.md">${text}</a>`
export type Packet = { assets: Assets; pair: Pair; storm: Storm; k: number }
function graph({ assets, storm, k, pair }: Packet) {
  const { before, after } = pair
  const obs = storm.observations[k]
  const samples = storm.rain.length
  const max = Math.max(
    10,
    Math.ceil(Math.max(before.deepest[k], after.deepest[k], (obs?.peakIn ?? 0) * INCH) * 10) * 10,
  )
  const x = (m: number) => 37 + (m / samples) * 654,
    y = (m: number) => 125 - (108 * m * 100) / max
  const line = (series: Pair['before']['series'], color: string, dash = '') =>
    `<path d="${series.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v.sensor[k]).toFixed(1)).join('')}" stroke="${color}" fill="none" stroke-width="2.6" stroke-dasharray="${dash || 'none'}"/>`
  const actual = obs
    ? `<path d="${obs.seconds.map((t, i) => (!i || t - obs.seconds[i - 1] > 300 ? 'M' : 'L') + x(t / 60).toFixed(1) + ' ' + y(obs.depthIn[i] * INCH).toFixed(1)).join('')}" stroke="#152b38" fill="none" stroke-width="2"/>`
    : ''
  const key = (v: string, c: string) => `<b><i class="swatch" style="background:${c}"></i>${v}</b>`
  return `<figure><div class="fig-title"><strong>${esc(assets.site.sensors[k].name)} · Street depth in cm</strong><div class="series-key">${obs ? key('FloodNet', '#152b38') : ''}${key('Baseline', '#007fa7')}${key('Plan · dashed', '#008351')}</div></div>
 <svg role="img" aria-label="Measured and modeled depth over elapsed minutes" viewBox="0 0 704 150">
 <g font-family="Arial" font-size="11" fill="#516c77">
 ${[0, 0.25, 0.5, 0.75, 1].map((v) => `<path d="M37 ${y((max * v) / 100)}H691" stroke="#cedadd"/><text x="29" y="${y((max * v) / 100) + 3}" text-anchor="end">${+(v * max).toFixed(1)}</text>`).join('')}
 ${[0, 0.25, 0.5, 0.75, 1].map((v) => `<text x="${x(v * samples)}" y="143" text-anchor="${v === 1 ? 'end' : 'middle'}">${Math.round(samples * v)}${v === 1 ? ' min' : ''}</text>`).join('')}
 </g>${actual}${line(before.series, '#007fa7')}${line(after.series, '#008351', '7 4')}</svg></figure>`
}
function cover(c: Packet) {
  const { storm, k, pair } = c
  const { before: a, after: b, cost: e } = pair
  const gap = a.kpi.harmful - b.kpi.harmful
  const saved = a.impact && b.impact ? avoided(a.impact.damage, b.impact.damage) : null
  const sensitive = a.impact && b.impact && lossChange(a.impact, b.impact)[1].contactLarger
  const profile = storm.observations[k]
  const w = eventWindow(storm)
  const clock = w
    ? `New York window · ${w.date} ${w.clock}. UTC key ${esc(w.key)}. Time in elapsed minutes.`
    : 'Time is elapsed from the start of the model window.'
  const reading = profile
    ? 'FloodNet measured ' + qty(profile.peakIn * INCH * 100, 1) + ' cm at this sensor.'
    : storm.kind === 'design'
      ? 'A design storm has no observed profile.'
      : 'There is no matched sensor profile. Missing readings are not zero.'
  const message =
    gap > 0
      ? 'less deep water beside buildings'
      : gap < 0
        ? 'more deep water beside buildings'
        : 'change in deep water beside buildings'
  const n = (v: number) => qty(v * 100)
  const line = (name: string, x: number, y: number, fmt: (v: number) => string = count) => [
    name,
    fmt(x),
    fmt(y),
    (y - x > 0 ? '+' : '') + fmt(y - x),
  ]
  return `<div class="kicker">Stormwater assessment &nbsp; / &nbsp; ${dateName(storm)} &nbsp; / &nbsp; ${a.dx} m ${pair.mode.toLowerCase()}</div>
 <h1>${esc(pair.title)}</h1>
 <p class="summary">This concept covers ${e.blocks === 1 ? 'one block' : count(e.blocks) + ' blocks'} in Hollis. It adds ${qty(e.storage)} m³ of storage${e.conveyance ? ' and ' + qty(e.conveyance, 3) + ' m³/s of assumed trunk capacity' : ''}. Both cases receive ${qty(storm.mm)} mm over ${count(storm.rain.length)} minutes.</p>
 <div class="metrics">
 ${badge('Typical capital', shortMoney(e.capital[1]), moneyRange(e.capital))}
 ${badge('Peak exterior volume', a.kpi.harmful > 0 ? percent(Math.abs(gap) / a.kpi.harmful, 2) : '—', message, gap < 0)}
 ${badge('Direct loss avoided', saved ? signedMoney(saved[1]) : '—', sensitive ? 'Sensitive to opening height' : 'Middle entry-height assumption', !!sensitive || (!!saved && saved[1] < 0))}
 </div>
 ${graph(c)}
 <p class="footnote">${reading} Lines use the pavement under the sensor as the reference. ${clock} Coincident lines may cover one another.</p>
 <h2>Exposure during this storm</h2>
 ${table(
   ['Measure', 'Baseline', 'With works', 'Change'],
   [
     line('Sensor peak, cm', a.deepest[k], b.deepest[k], n),
     ...thresholds.map((h, i) =>
       line(
         'Buildings at or above ' + Math.round(h / INCH) + ' in',
         a.kpi.affected[i],
         b.kpi.affected[i],
       ),
     ),
     line('Residential buildings at 12 in or more', a.kpi.residential, b.kpi.residential),
     line('Below-grade basement proxy', a.kpi.basements, b.kpi.basements),
     line('Peak flooded area at 4 in, ha', a.kpi.area, b.kpi.area, (v) => qty(v / 1e4, 2)),
     line('Road length at 12 in, km', a.kpi.street, b.kpi.street, (v) => qty(v / 1e3, 2)),
     line('Deep water beside buildings, m³', a.kpi.harmful, b.kpi.harmful, (v) => qty(v, 1)),
     line(
       'Exposure over time, m³·h',
       exposureWindow(a.series, a.series).volumeHours,
       exposureWindow(a.series, b.series).volumeHours,
       (v) => qty(v, 1),
     ),
   ],
   'compact',
 )}
 <p class="footnote">Counts use each main building’s exterior maximum. The basement proxy requires a residential below-grade code and 12 in outside. Volume counts water at least 12 in deep beside buildings at its peak. The last row integrates that volume across the window.${b.impact?.paired ? ' Among residences, ' + count(b.impact.paired.residential.dropped) + ' fell below 12 in and ' + count(b.impact.paired.residential.added) + ' newly reached it.' : ''}</p>
 <div class="callout${!pair.key || gap < 0 ? ' warn' : ''}"><b>${pair.key ? 'Reference comparison.' : 'Exploratory browser comparison.'}</b> ${pair.key ? 'These paired calculations kept the drainage settings and rainfall fixed.' : 'Coarse cells blend roads, yards and buildings. Rerun at the reference resolution before using this estimate.'} No indoor flooding or structural safety has been established. ${basis}</div>`
}
function fieldNote(items: ReturnType<typeof lots>) {
  const s = fieldScope(items)
  const parts = [
    s.roofFootprints ? 'Mapped roof footprints to check · ' + count(s.roofFootprints) : '',
    s.gardenPatches
      ? 'Garden patches · ' +
        count(s.gardenPatches) +
        '. Single-cell patches · ' +
        count(s.singleGardens)
      : '',
    s.sewerPatches
      ? 'Sewer allowance patches · ' + count(s.sewerPatches) + '. Pipe alignment requires a survey'
      : '',
  ].filter(Boolean)
  if (!parts.length) return ''
  return `<h2>Field checks by location</h2><p>${parts.join('. ')}. Patch cells share edges. Use GeoJSON groups to plan visits. Check access and utility conflicts before pricing.</p>`
}
const schedule = (e: Estimate, cells: ReturnType<typeof lots>) => {
  const lines = e.lines
  return `<div class="kicker${lines.length >= 5 ? ' long-schedule' : ''}">Cost basis &nbsp; / &nbsp; metric quantities</div><h1>Quantities and sizing</h1>
 <p class="summary">Quantities use site area or pipe length. Municipal programs inform the prices. ${basis}</p>
 <h2>Capital cost</h2>
 ${table(
   ['Practice', 'Quantity', 'Unit price¹', 'Low', 'Typical', 'High'],
   [
     ...lines.map((l) => [
       names[l.kind],
       qty(l.quantity) + (l.kind === 'sewer' ? ' m' : ' m²'),
       shortMoney(P.practice[l.kind].capital.value[1]),
       ...amount(l.capital),
     ]),
     ['Total', '—', '—', ...amount(e.capital)],
   ],
   'dense',
 )}
 <p class="footnote">¹ Typical dollars per m², or per metre of equivalent sewer length. Partial cells count in proportion to the assigned share. The CSV gives the corresponding block totals.</p>
 <h2>Storage and drainage check</h2>
 ${table(
   ['Practice', 'Volume, m³', 'Outlet, L/s', 'Empty, h', 'Limit, h', 'Screen'],
   lines.map((l) => [
     names[l.kind],
     l.storage ? qty(l.storage, 2) : '—',
     l.outlet ? qty(l.outlet * 1e3, 3) : '—',
     l.hours ? qty(l.hours) : '—',
     l.hours ? qty(l.limit) : '—',
     l.conveyance ? 'Capacity' : l.meets ? 'Within' : 'Review',
   ]),
   'dense',
 )}
 <p class="footnote">Volume equals area times effective storage depth. Nominal outlet equals volume divided by assumed emptying time. “Within” checks the assumed time against the practice limit. Confirm infiltration, freeboard and outlet hydraulics on site.${e.conveyance ? ' The equivalent sewer adds ' + qty(e.conveyance, 3) + ' m³/s by a full-flow Manning estimate. Confirm inverts, trunk availability and inlet restrictions.' : ''}</p>
 <h2>Annual maintenance allowance</h2>
 ${table(['Practice', 'Low', 'Typical', 'High'], [...(lines.length < 5 ? lines.map((l) => [names[l.kind], ...amount(l.maintenance)]) : []), ['Total', ...amount(e.maintenance)]], 'dense')}
 <p class="footnote">Maintenance varies by practice and capital cost. See the CSV for each allowance. Estimates exclude financing, escalation and replacement.</p>
 ${lines.length <= 3 ? fieldNote(cells) : ''}
 <div class="callout"><b>Before procurement.</b> Verify subsurface conditions, ownership, utilities, roof loads, accessibility, soil tests, safe overflow and downstream connections. Obtain current bids and agree on a maintenance operator.</div>`
}

function performancePage({ assets, pair, storm }: Packet) {
  const { before, after } = pair
  const data = assets.suite?.models ?? []
  const delta = (a: number, b: number) => qty(a - b, 1)
  const pairValue = (x: number, y: number) => count(x) + ' → ' + count(y)
  function result(
    s: Storm,
    a: Pick<Pair['before'], 'kpi' | 'impact'>,
    b: Pick<Pair['after'], 'kpi' | 'impact'>,
  ) {
    const saving = a.impact && b.impact ? lossChange(a.impact, b.impact)[1] : null
    return [
      dateName(s) +
        (s.kind === 'check' ? ' *' : '') +
        (eventWindow(s)?.shifted ? '<br>UTC ' + esc(s.id) : ''),
      qty(s.mm),
      pairValue(a.kpi.residential, b.kpi.residential),
      pairValue(a.kpi.basements, b.kpi.basements),
      delta(a.kpi.harmful, b.kpi.harmful),
      saving === null ? '—' : signedMoney(saving.total) + (saving.contactLarger ? ' †' : ''),
    ]
  }
  const rows: ReturnType<typeof result>[] = []
  if (pair.key) {
    for (const s of assets.storms) {
      const a = data.find((m) => m.storm === s.id && m.plan === 'base'),
        b = data.find((m) => m.storm === s.id && m.plan === pair.key)
      if (a && b) rows.push(result(s, a, b))
    }
  }
  if (!rows.length) rows.push(result(storm, before, after))
  const a = before.impact,
    b = after.impact
  const loss = a && b ? avoided(a.damage, b.damage) : null
  const split = a && b ? lossChange(a, b)[1] : null
  const change = b?.paired?.changes[1]
  const hazard = ['Low', 'Moderate', 'Significant', 'Extreme'].map((n, i) => [
    n,
    a ? qty(a.hazard[i] / 1e4, 2) : '—',
    b ? qty(b.hazard[i] / 1e4, 2) : '—',
  ])
  const t = P.impact.entry.value
  const liveNote = pair.key
    ? 'Same sites in each run. New York start dates, with UTC key when different. Asterisks mark extra checks. Design rain lasts one hour.'
    : 'Only the selected storm was run with this live plan. More storms and the full-resolution model are needed to test transfer.'
  return `<div class="kicker">Model outcomes &nbsp; / &nbsp; ${before.dx} m grid</div><h1>Performance by storm</h1>
 <p class="summary">${liveNote}</p>
 ${table(['Storm', 'Rain, mm', 'Residential', 'Basements', 'Saved, m³', 'Loss avoided'], rows, 'compact')}
 <p class="footnote">Arrows show residential and below-grade buildings at 12 in before → after. Saved volume is the drop in peak deep water beside buildings. Negative savings mean an increase. † The entry step exceeds the depth effect in magnitude. ${basis}</p>
 <h2>${dateName(storm)} &nbsp; / &nbsp; selected event</h2>
 <div class="twocol">
 <div><h3>Hazard area in hectares</h3>
 ${table(['Rating', 'Baseline', 'With works'], hazard, 'compact')}
 <p class="footnote">Each wet cell contributes at its worst sampled minute, using simultaneous depth and velocity. The rating includes the UK FD2321 urban debris allowance.</p></div>
 <div><h3>Estimated direct loss</h3>
 ${table(
   ['Entry', 'Baseline', 'With works'],
   t.map((n, i) => [n + ' in', a ? shortMoney(a.damage[i]) : '—', b ? shortMoney(b.damage[i]) : '—']),
   'compact',
 )}
 <p class="footnote">Opening heights are scenarios. JRC North America depth–damage curves use a residential or commercial proxy and main-building area. Losses use 2025 US dollars.</p></div>
 </div>
 <div class="callout"><b>Loss sensitivity.</b> ${split ? `At the ${split.inch} in opening, ${signedMoney(split.contact)} comes from crossing the entry height and ${signedMoney(split.depth)} from depth changes. Even a tiny crossing can trigger a large loss.` : ''} Avoided loss across assumptions ranges from ${loss ? moneyRange(loss) : 'unavailable'}. Excludes indirect losses and life safety.</div>
 <h3>Local changes</h3>
 <p>${change ? `Across residential buildings, ${count(change.down)} had an outside peak at least ${change.inch} in lower and ${count(change.up)} at least that much higher. ` : 'Counts can rise even when total volume falls. '}Review increases locally. Exterior changes cannot establish avoided indoor flooding.</p>`
}

function evidencePage({ assets, storm, pair }: Packet) {
  const s = assets.study
  const model = assets.suite?.models.find((m) => m.plan === 'base' && m.storm === storm.id)
  const c = assets.study?.shipped ?? assets.replay.run.candidate
  const held = s?.held.pooled
  const curves = s && profileFit(s.held.pairs)
  const row = (name: string, totals: NonNullable<typeof held>) => [
    name,
    totals.depthHits + ' / ' + totals.count,
    qty(totals.mae * 100),
    totals.timeHits + ' / ' + totals.count,
    md(totals.timeMae),
    efficiencyText(totals.nse),
  ]
  const study =
    s && held && curves
      ? `<h2>Checks against FloodNet</h2>
 <p>Each dated row tests a storm held back while the other three selected from ${s.settings} settings at ${s.searchDx} m. Scores use ${s.dx} m cells. Calibration uses all four storms.${s.folds.every((f) => candidateKey(f.candidate) === candidateKey(s.shipped)) ? ' Every fold chose the same setting as calibration.' : ''}</p>
 ${table(['Comparison', 'Peak hits', 'MAE, cm', 'Time hits', 'MAE, min', 'NSE'], [...s.folds.map((f) => row(f.heldOut, f.withheld.summary)), row('Pooled held out', held), row('Calibration', s.calibration.pooled)], 'compact')}
 <p class="footnote">Peak hits fall within ±30% of observed depth. Time hits fall within ±15 min. MAE is mean absolute error for available pairs. Nash–Sutcliffe efficiency (NSE) equals one for a perfect fit and zero for the observed mean.</p>
 <div class="callout${held.depthPass && held.timePass ? '' : ' warn'}"><b>Held-out result.</b> ${percent(held.depthFraction, 1)} of peaks fell within tolerance, ${held.depthPass ? 'meeting' : 'below'} the 60% target. ${held.timeHits} of ${held.count} peak times fell within tolerance. The pooled score combines different storms. Efficiency is ${efficiencyText(curves.withinNse)} when each profile supplies its own mean. On ${curves.worse} of ${curves.scored} profiles, a flat line at that mean fit better than the model. No observed data test the proposed works.</div>`
      : '<p>Matched FloodNet studies are unavailable in this build.</p>'
  return `<div class="kicker">Evidence &nbsp; / &nbsp; assumptions and limits</div><h1>Design basis</h1>
 <p class="summary">USGS terrain and City records define the ${assets.site.nx} × ${assets.site.ny} cell domain. From a dry start, a first-order HLL solver advances shallow water with Chen–Noelle reconstruction and Manning friction.</p>
 ${study}
 <div class="note-grid">
 <div><h3>Drainage and forcing</h3><p>Model ${c.level} applies ${qty(c.capacity, 2)} mm/h of capacity over connected surfaces${c.level === 'L1' ? ' with ' + percent(c.clog ?? 0) + ' inlet blockage' : ''}. Mapped catch basins and topographic pools approximate drainage. Recorded storms use spatially uniform radar-based rain. Small-scale bursts and pipe backflow can be missed.</p></div>
 <div><h3>How sites were chosen</h3><p>${pair.key === 'grey' ? 'The sewer comparator allocates the same nominal capital as the surface plan to equivalent pipes. Spare downstream capacity is assumed.' : pair.key || pair.steps ? 'Tagged water identifies promising origins and paths in May. A ' + P.optimization.factor.value * assets.site.dx + ' m screen tests candidate packages by simulated reduction per dollar. A greedy choice can miss a better combination.' : 'Manual selection uses mapped land cover and slope. The screen blocks known conflicts including mapped existing assets. Feasibility requires field inspection.'}</p></div>
 <div><h3>Hydraulic checks</h3><p>${gateLine} in the solver suite. ${model ? 'The ' + model.dx + ' m baseline rain budget closed to a relative residual of ' + model.budget.relative.toExponential(2) + '. ' : ''}First-order 4 m cells can delay steep, thin flows. Alleys, curbs and thresholds may be missing.</p></div>
 <div><h3>Use and review</h3><p>Compare priorities and commission field surveys. Confirm rainfall, basement elevations, combined-sewer constraints and local impacts. The model does not issue warnings. Require engineering review before construction or funding decisions.</p></div>
 </div>
 <h3>Sources and reproducibility</h3>
 <p class="footnote">FloodNet NYC, NYC Open Data, USGS 3DEP, NOAA MRMS, Iowa Environmental Mesonet, FHWA HEC-22, NYC DEP, UK Defra and European Commission JRC. See the linked methods and checks.</p>
 <div class="source-list">${link('DATA_SOURCES', 'Data register')}${link('METHODS', 'Methods')}${link('VALIDATION', 'Validation')}${link('COSTS', 'Prices')}${link('ECONOMICS', 'Losses')}${link('LIMITATIONS', 'Limits')}<a href="${live}">Interactive model</a></div>`
}

export function documentSet(c: Packet) {
  const { assets, pair, storm } = c
  const cells = lots(assets.grid, pair.plan)
  const ref = drawingID(cells)
  const svg = planSheet(assets, cells, pair.title)
  const paper =
    strip('Preliminary engineering report', ref, 1, cover(c)) +
    strip('Site plan and legend', ref, 2, svg) +
    strip('Cost and drainage checks', ref, 3, schedule(pair.cost, cells)) +
    strip('Scenario comparison', ref, 4, performancePage(c)) +
    strip('Engineering basis', ref, 5, evidencePage(c))
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=805"><title>Rainprint · ${ref} · ${esc(storm.id)}</title><style>${css}</style></head><body><main>${paper}</main></body></html>`
  const files = {
    html: () => html,
    svg: () => svg,
    geojson: () => planGeoJSON(assets.site, cells),
    dxf: () => planDXF(assets.site, cells),
    csv: () => planCSV(cells),
  }
  return { ref, files, stem: ref + '-' + storm.id }
}
