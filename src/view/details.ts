import type { Run } from '../model/simulate.ts'
import type { Storm, Site } from '../model/site.ts'
import { INCH, thresholds } from '../model/hydrology.ts'
import { icon, esc } from './icons.ts'
import { term, readingGuide } from './terms.ts'
import { dateName, count, Units, percent } from './format.ts'
import { graph } from './charts.ts'
import { gates, gateLine } from './shell.ts'
import { repo } from '../data.ts'
import type { TrialResult } from '../live.ts'

export const row = (name: string, value: string, hint = '') =>
  `<div class="pair">${term(name, hint)}<strong>${value}</strong></div>`
export const foot = (name: string, path: string) =>
  `<a class="link" target="_blank" rel="noopener" href="${repo}/blob/main/${path}">${name}${icon('external', 14)}</a>`
export function peakDisplay(storm: Storm, run: Run, k: number, u: Units) {
  const obs = storm.observations[k]
  const height = (m: number) => `${u.depth(m).toFixed(2)} <small>${u.height}</small>`
  return `<div class="peaks">
   <div><span>Measured peak</span><strong>${obs ? height(obs.peakIn * INCH) : '—'}</strong></div>
   <div><span>${storm.kind === 'design' ? 'One-hour peak' : 'Model peak'}</span><strong class="water-text">${height(run.deepest[k])}</strong></div>
 </div>`
}
export function sensorHeading(site: Site, k: number) {
  return `<div class="overline"><i class="pulse"></i> FLOODNET SENSOR ${(k + 1).toString().padStart(2, '0')}</div>
    <h2><button id="switch-sensor" aria-label="Change sensor, currently ${esc(site.sensors[k].name)}">${esc(site.sensors[k].name)}${icon('down', 19)}</button></h2>`
}
export function stormStats(run: Run, u: Units) {
  const { kpi } = run
  return `<div class="section-heading"><h3>Storm footprint</h3><button class="icon-btn" data-help="impact" title="How exposure is counted" aria-label="How exposure is counted">${icon('info', 16)}</button></div>
   ${row('Buildings at ' + u.d(thresholds[1], u.metric ? 1 : 0) + '+', count(kpi.affected[1]), 'Exterior water reaches this depth on at least one adjacent cell.')}
   ${row('Basement risk proxy', count(kpi.basements), 'Residential buildings with basement codes indicating below-grade space and at least a foot of water outside.')}
   ${row('Peak flood area', u.a(kpi.area), 'Largest simultaneous footprint that reached four inches.')}
   ${row('Roads at ' + u.d(thresholds[1], u.metric ? 1 : 0) + '+', u.l(kpi.street), 'Maximum simultaneous street length at this depth or deeper.')}`
}
export function tracePanel(
  site: Site,
  storm: Storm,
  run: Run,
  k: number,
  u: Units,
  canTrace = false,
  indexed = false,
) {
  const cta = canTrace
    ? `<button class="primary amber-btn" id="start-trace">${icon('trace', 19)}${indexed ? 'Trace this flood' : 'Trace in this browser'}${icon('arrow', 17)}</button>${indexed ? '' : '<p class="note">This storm uses a live, coarser grid for tracing. Timing depends on your device.</p>'}`
    : ''
  return `<div class="section focus-section">
    ${sensorHeading(site, k)}
    ${peakDisplay(storm, run, k, u)}
    ${graph(storm, run, k, u)}
    ${cta}
   </div>
   <div class="section impact">${stormStats(run, u)}</div>
   <div class="section action">${canTrace ? '' : '<button class="primary" data-open="fix">Test a fix' + icon('arrow', 18) + '</button>'}
   <p class="note">Screening model · ${run.dx} m grid · ${run.candidate.level} drainage</p></div>`
}
export function fixPanel(
  storm: Storm,
  run: Run,
  k: number,
  u: Units,
  before: TrialResult | null,
  after: TrialResult | null,
  rate: number,
  mode: string,
  trialLevel: 'L0' | 'L1',
) {
  const at = (v: number) => u.intensity(v)
  const compare = (name: string, a: string, b: string) =>
    row(name, `<span class="old">${a} → </span><span class="good">${b}</span>`)
  return `<div class="section"><div class="overline green">${icon('fix', 15)} DRAINAGE TEST</div>
    <h2>How much can drains take?</h2>
    <p>Change how fast connected roofs and streets can drain during the ${dateName(storm)} storm.</p>
    ${row('Reference capacity', at(run.candidate.capacity))}
    <div class="picker" aria-label="Trial drainage model"><button data-level="L0" aria-pressed="${trialLevel === 'L0'}">Uniform loss</button><button data-level="L1" aria-pressed="${trialLevel === 'L1'}">Street inlets</button></div>
    <p class="note">${trialLevel === 'L0' ? 'L0 spreads losses across hard surfaces.' : 'L1 limits flow at mapped inlets · ' + percent(run.candidate.clog ?? 0.5) + ' blocked.'} The baseline uses ${run.candidate.level}.</p>
    <label for="capacity" class="pair">Trial capacity <strong id="trial-rate">${at(rate)}</strong></label>
    <input id="capacity" type="range" min="0" max="60" step="1" value="${rate}">
    <div class="ends"><span>${at(0)}</span><span>${at(60)}</span></div>
    <button class="primary green-btn" id="solve">${icon('play', 17)} Run comparison</button>
    <div id="progress" role="status"></div>
    <p class="note">Live ${mode === 'gpu' ? 'GPU or Worker' : 'Worker'} preview · 32 m grid for both runs</p></div>
    ${
      before && after
        ? `<div class="section">${row('Preview engine', after.mode)}
      <h3>Baseline → Trial</h3>
      ${compare('Sensor peak', u.d(before.deepest[k]), u.d(after.deepest[k]))}
      ${compare('Residential buildings', count(before.kpi.residential), count(after.kpi.residential))}
      ${compare('Below-grade risk', count(before.kpi.basements), count(after.kpi.basements))}
      ${compare('Peak area', u.a(before.kpi.area), u.a(after.kpi.area))}
      ${compare('Roads', u.l(before.kpi.street), u.l(after.kpi.street))}
      <button class="secondary" id="clear">Restore original replay</button>
    </div>`
        : `<div class="section"><h3>How to read this test</h3>
    <p>Both runs start dry. Uniform capacity is a simplified limit on street drainage. Small alleys and local depressions blur at preview resolution.</p>
    <p>The map divider compares equal grids. Use the reference replay for sensor readings.</p></div>`
    }`
}
export function provePanel(site: Site, storm: Storm, run: Run, k: number, u: Units) {
  const obs = storm.observations[k]
  return `<div class="section">
 ${sensorHeading(site, k)}
 ${peakDisplay(storm, run, k, u)}
 ${graph(storm, run, k, u)}
 ${obs ? row('Peak difference', (run.deepest[k] >= obs.peakIn * INCH ? '+' : '') + u.d(run.deepest[k] - obs.peakIn * INCH, 2)) : storm.kind === 'design' ? '<p>Design rainfall has no observed flood to compare.</p>' : '<p>No recorded event profile at this sensor.</p>'}
 ${row(storm.kind === 'design' ? 'Design rainfall' : 'Radar rainfall', u.rain(storm.mm))}
 ${row('Water balance error', run.budget.relative.toExponential(1))}
 <p class="note">${storm.kind === 'design' ? 'The design replay stops with the rain. Water can peak later. ' + foot('See the dry follow-up', 'docs/AFTER_RAIN_RESULTS.md') : storm.kind === 'check' ? 'Smaller event outside calibration. Gaps in sensor readings stay open.' : 'Screening run. Gaps in sensor readings stay open.'}</p>
 </div><div class="section">
  <div class="section-heading"><h3>Verification</h3><span class="good">${gateLine}</span></div>
  <button id="scorecard" class="secondary">${icon('verified', 18)} See benchmark results</button>
  <div class="links">${foot('Methods', 'docs/METHODS.md')}${foot('Data sources', 'docs/DATA_SOURCES.md')}${foot('Limits', 'docs/LIMITATIONS.md')}</div>
 </div>`
}
export function scorecard() {
  const names: Record<string, string> = {
    A1: 'Lake at rest',
    A2: 'Rain and mass conservation',
    A3a: 'Uniform subcritical flow',
    A3b: 'Steep street flow',
    A4: 'Rain on a plane',
    A5: 'Wet and dry dam breaks',
    A6: 'Axis symmetry',
    B1: 'Water balance with inlets',
    P1: 'Raindrop source tracking',
    G1: 'GPU and reference agreement',
  }
  return `<p>These tests check the solver against known solutions, conservation laws and an independent floating-point backend.</p>
   ${Object.entries(gates)
     .map(([id, g]) => row(id + ' · ' + names[id], g.pass ? '<span class="good">Pass</span>' : 'Fail'))
     .join('')}
   <p>Tag volumes vs. water volume · R² ${gates.P1.r2.toFixed(5)} in ${gates.P1.zoneWidth} m zones. Error in the deepest zones · ${percent(Math.abs(gates.P1.pondedError), 3)}.</p>
   <p>GPU depth-map error ${percent(gates.G1.mapError, 5)} over wet cells in the ${gates.G1.dx} m design test. Thin, fast water on steep ground concentrates too slowly at coarse resolution.</p>
   ${foot('Analytical results', 'results/analytical.json')} ${foot('GPU test', 'results/gpu.json')}`
}
export function help(mode: string) {
  return `<p><strong>Every flood has a rainprint. Trace it. Fix it. Prove it.</strong></p>
 <p>Blue shows simulated surface depth. Brighter blue means deeper water. White traces on the chart are street measurements from FloodNet. Cyan follows the model at the sensor height.</p>
 <p>Drag to pan. Pinch or scroll to zoom. Shift-drag rotates the scene. On the keyboard, use the arrow and +/− keys with the map focused. Enter inspects the center.</p>
 <p>In Trace, click a wet patch to follow sampled water back to its source. The amber button targets the measured peak at the selected sensor.</p>
 <p>Pick a sensor on the map or use the street name in the panel. Drag either chart to change time. Times are local to New York.</p>
 <p>Map mode · ${mode === 'flat' ? '2D replay without WebGL' : mode === 'gpu' ? 'WebGL 3D with GPU previews' : 'WebGL 3D with Worker previews'}.</p>
 <p>Research prototype for screening only. Never use it for emergency decisions or construction.</p>
 ${readingGuide()}
 ${foot('Data and licences', 'docs/DATA_SOURCES.md')}`
}
export const impactHelp = `<p>We count each main building once if the water outside it reaches the threshold during the storm. The basement proxy uses municipal codes for below-grade space. The model cannot determine whether water entered a home or whether anyone occupied that space.</p>
 <p>The area is the most ground under at least four inches at one time. Street length uses a one-foot screening threshold. Local depths, debris and flow speeds vary. Never use this map to route travel.</p>`
