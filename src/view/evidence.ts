import { peakCheck } from '../model/peak-check.ts'
import { profileFit } from '../model/profile-fit.ts'
import type { Study } from '../../scripts/observational.ts'
import type { Run } from '../model/simulate.ts'
import type { Site, Storm } from '../model/site.ts'
import type { Candidate } from '../model/hydrology.ts'
import { candidateKey, tolerances } from '../model/protocol.ts'
import { esc, icon } from './icons.ts'
import { graph } from './charts.ts'
import { profileGrid } from './profiles.ts'
import { peakDisplay, row, foot, sensorHeading } from './details.ts'
import { dateName, percent, Units, efficiencyText } from './format.ts'
import { gateLine } from './shell.ts'

import type { Comparison } from '../model/observation-files.ts'
export type { Comparison } from '../model/observation-files.ts'
const pm = (v: number) => (v >= 0 ? '+' : '')
const modelName = (c: Candidate, u: Units) =>
  c.level +
  ' · ' +
  u.intensity(c.capacity) +
  (c.clog !== undefined ? ' · ' + percent(c.clog) + ' blocked' : '')
export function chartRun(study: Study, s: Storm, run: Run, which: Comparison): Run {
  const f = study.folds.find((v) => v.heldOut === s.id)
  if (!f) return run
  const source = f[which]
  return {
    ...run,
    candidate: which === 'withheld' ? f.candidate : study.shipped,
    deepest: source.depth.map((h) => Math.max(...h)),
    series: run.series.map((v, i) => ({ ...v, sensor: source.depth.map((h) => h[i]) })),
  }
}
export function evidencePanel(
  study: Study,
  site: Site,
  storm: Storm,
  run: Run,
  k: number,
  u: Units,
  which: Comparison,
) {
  const held = which === 'withheld'
  const fold = study.folds.find((r) => r.heldOut === storm.id)!
  const totals = held ? study.held : study.calibration
  const pair = totals.pairs.find((p) => p.storm === storm.id && p.sensor === k)
  const sensor = totals.sensors.find((s) => s.sensor === k)!
  const low = totals.sensors.reduce((a, b) => (b.depthFraction < a.depthFraction ? b : a))
  const input = fold[which].ensemble
  const variant = input.map((x) => x.peak[k])
  const airport = input.find((x) => x.variant === 'gauge')!
  const pooled = totals.pooled
  const different = candidateKey(study.shipped) !== candidateKey(fold.candidate)
  const description = held
    ? 'This storm was left out when choosing drainage settings.'
    : 'All four storms helped choose this model, including the one shown.'
  const altLabel = !held
    ? ''
    : different
      ? ' The map stays on the calibrated replay.'
      : ' The other storms picked the same setting as the full fit.'
  return `<div class="section study">
  <div class="picker assessment" role="group" aria-label="Comparison protocol">
   <button data-score="withheld" aria-pressed="${held}">Held out</button>
   <button data-score="calibrated" aria-pressed="${!held}">Calibration</button>
  </div>
  <div class="storm-list" aria-label="Select a measured storm">${study.folds.map((f) => `<button data-storm="${f.heldOut}" aria-pressed="${f.heldOut === storm.id}">${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(f.heldOut))}</button>`).join('')}</div>
  ${sensorHeading(site, k)}
  ${peakDisplay(storm, run, k, u)}
  ${graph(storm, run, k, u)}
  <button class="all-curves" data-evidence="folds"><span>All storms</span>
    <strong class="${pooled.depthPass ? 'good' : 'amber'}">${pooled.depthHits}/${pooled.count} peaks within ±${percent(tolerances.relativePeak)}</strong>
    ${icon('right', 15)}</button>
  <button class="all-curves by-sensor" data-evidence="station">
    <span><span>This sensor</span>
    <strong class="${sensor.depthPass ? 'good' : 'amber'}">${sensor.depthHits}/${sensor.count} peaks within ±${percent(tolerances.relativePeak)}</strong></span>
    ${low.sensor !== k && low.depthFraction < sensor.depthFraction ? `<span class="lowest-rate"><span>Lowest rate · ${esc(study.sensors[low.sensor].split(' / ')[0])}</span><strong class="${low.depthPass ? 'good' : 'amber'}">${low.depthHits}/${low.count} in band</strong></span>` : ''}
    ${icon('right', 15)}</button>
  <p class="note">${description}${altLabel}</p>
  ${
    pair
      ? row(
          'Peak error',
          pm(pair.difference) +
            u.d(pair.difference, 2) +
            ' · ' +
            pm(pair.relative) +
            percent(pair.relative),
          'Model minus sensor. Negative means the model was too low.',
        ) +
        row(
          'Peak time',
          pair.timing === null ? 'No model peak' : pm(pair.timing) + pair.timing.toFixed(1) + ' min',
          'Positive means the model peaked later than FloodNet.',
        ) +
        row(
          'Curve fit · NSE',
          efficiencyText(pair.nse),
          'Nash–Sutcliffe efficiency is one for an exact match. A negative score is worse than using the measured mean.',
        )
      : '<p>No quality-controlled flood profile here. Missing readings are excluded.</p>'
  }
  <button class="secondary compact-button" data-evidence="rain">${icon('rain', 17)} Rainfall sensitivity${icon('right', 15)}</button>
  <p class="note">${fold.gauge} ${u.rain(airport.mm)} · Radar ${u.rain(fold.radarMm)}<br>Peak range at ${study.searchDx} m · ${u.d(Math.min(...variant))} to ${u.d(Math.max(...variant))}</p>
 </div>
 <div class="section">
   <div class="section-heading"><h3>${held ? 'Held-out storms' : 'Calibration set'}</h3><button class="icon-btn" data-evidence="method" aria-label="Explain the validation protocol">${icon('info', 16)}</button></div>
   ${row('Peaks within ±30%', pooled.depthHits + ' / ' + pooled.count)}
   ${row('Times within ±15 min', pooled.timeHits + ' / ' + pooled.count)}
   ${row('Mean absolute peak error', u.d(pooled.mae))}
   <p class="note">${esc(modelName(run.candidate, u))}<br>Full replay · ${study.dx} m grid · ${dateName(storm)}</p>
 </div>
 <div class="section">
   <div class="section-heading"><h3>Solver checks</h3><span class="good">${gateLine}</span></div>
   <button id="scorecard" class="secondary">${icon('verified', 18)} Benchmark scorecard</button>
   <p class="note">Mass balance error · ${fold[which].budget.relative.toExponential(2)}. Passing physics tests cannot guarantee an accurate flood depth.</p>
   <div class="links">${foot('Full study', 'docs/VALIDATION.md')}${foot('Data', 'docs/DATA_SOURCES.md')}${foot('Limits', 'docs/LIMITATIONS.md')}</div>
 </div>`
}
function typicalPeak(study: Study, u: Units) {
  const a = peakCheck(study.held.pairs).pooled
  return `<section id="typical-peak">
 <h3>How well would a typical peak do?</h3>
 <p>For each test, take the middle peak measured at that sensor in the other storms. Average the middle two if needed. This comparison ignores the rain in the test storm.</p>
 ${row('Mean error size · model', u.d(a.modelMae, 2))}
 ${row('Mean error size · typical peak', u.d(a.medianMae, 2))}
 <p>The model came closer on ${a.closer} of ${a.count} profiles. This extra check did not affect which drainage settings were chosen.</p>
 </section>`
}
function evidenceFiles(mode: string) {
  return `<section class="observation-files">
    <h3>Check the data</h3>
    <p>${mode} · all sensors and test storms. Compare peaks, check the model at each FloodNet reading or take the full model curves with rainfall. Depths in meters, time in UTC.</p>
    <div><button data-verify-file="peaks">Peak checks CSV</button>
    <button data-verify-file="observations">Paired data CSV</button>
    <button data-verify-file="minutes">Model curves CSV</button></div>
  </section>`
}
function sensorRecord(study: Study, k: number, u: Units, which: Comparison, mode: string) {
  const totals = which === 'withheld' ? study.held : study.calibration
  const pairs = totals.pairs.filter((p) => p.sensor === k)
  const below = pairs.filter((p) => p.difference < 0).length
  const d = (v: number) => u.depth(v).toFixed(1)
  const signed = (v: number) => pm(v) + d(v)
  const band = '±' + percent(tolerances.relativePeak)
  const sensorRows = totals.sensors
    .map(
      (s) => `<tr>
  <th scope="row"><button class="link" data-evidence="station" data-evidence-sensor="${s.sensor}" aria-pressed="${k === s.sensor}">${esc(study.sensors[s.sensor])}</button></th>
  <td class="${s.depthPass ? 'good' : 'amber'}">${s.depthHits}/${s.count}</td>
  <td>${signed(s.bias)}</td><td>${d(s.mae)}</td></tr>`,
    )
    .join('')
  const stormRows = study.folds
    .map(({ heldOut: id }) => {
      const p = pairs.find((p) => p.storm === id)
      return `<tr><th scope="row"><button class="link" data-profile="${id}" data-station="${k}">${id}</button></th>
    ${
      p
        ? `<td>${d(p.measured)}</td><td>${d(p.model)}</td>
    <td class="${p.depthTarget ? 'good' : 'amber'}">${signed(p.difference)}</td>`
        : '<td colspan="3" class="missing-profile">No profile · excluded</td>'
    }</tr>`
    })
    .join('')
  return `<section class="sensor-record">
  <p>${mode} · peaks in ${u.metric ? 'centimeters' : 'inches'}. Select a street to see its storms. The band counts model peaks within ${band} of the measured peak.</p>
  <table aria-label="Peak checks by sensor" class="readings"><thead><tr><th>Street</th><th>In band</th><th>Bias</th><th>MAE</th></tr></thead>
  <tbody>${sensorRows}</tbody></table>
  <p>Bias averages the signed peak errors (model minus measured). MAE averages their absolute sizes.</p>
  <h3>${esc(study.sensors[k])}</h3>
  <p>The model was below ${below} of ${pairs.length} measured peaks. Select a date to open that storm.</p>
  <table aria-label="Peaks by event at ${esc(study.sensors[k])}" class="readings"><thead><tr><th>Event (UTC)</th><th>Measured</th><th>Model</th><th>Error</th></tr></thead>
  <tbody>${stormRows}</tbody></table>
  </section>
  ${evidenceFiles(mode)}
  ${foot('How the profiles are scored', 'docs/VALIDATION.md')}`
}
export function evidenceDetails(
  study: Study,
  storm: Storm,
  k: number,
  u: Units,
  which: Comparison,
  topic: string,
  storms: Storm[],
) {
  const fold = study.folds.find((f) => f.heldOut === storm.id)!
  const held = which === 'withheld'
  const totals = held ? study.held : study.calibration
  const p = totals.pooled
  const mode = held ? 'Held out' : 'Calibration'
  if (topic === 'station')
    return { title: 'Model fit by sensor', body: sensorRecord(study, k, u, which, mode) }
  if (topic === 'rain') {
    const input = fold[which].ensemble
    const names = {
      radar: 'Site radar',
      low: 'Radar −20%',
      high: 'Radar +20%',
      gauge: fold.gauge + ' gauge',
    }
    return {
      title: 'How much does rain matter?',
      body: `<p>${dateName(storm)} · ${esc(study.sensors[k])} · ${mode}</p>
   <table class="readings"><thead><tr><th>Input</th><th>Rain</th><th>Model peak</th></tr></thead><tbody>
   ${input.map((v) => `<tr><th>${names[v.variant]}</th><td>${u.rain(v.mm)}</td><td>${u.d(v.peak[k], 2)}</td></tr>`).join('')}</tbody></table>
   <p>All four runs use the same ${study.searchDx} m screening mesh and the same drainage settings. ${study.dx < study.searchDx ? 'The main curve uses the finer ' + study.dx + ' m mesh.' : 'The main curve uses the same mesh.'}</p>
   <p>We apply the radar pixel at 183rd Street across the site. The airport gauge can miss a local burst. Their differences describe input sensitivity. They are not confidence limits.</p>
   ${foot('Rainfall sources', 'docs/DATA_SOURCES.md')}`,
    }
  }
  if (topic === 'folds') {
    const test = held ? 'withheld' : 'calibrated'
    const curves = profileFit(totals.pairs)
    return {
      title: mode + ' across storms',
      body: `<p>${held ? 'Each event below was excluded from its own fit.' : 'All main storms were used together for this fit.'} ${p.count} available sensor profiles enter the score.</p>
   ${profileGrid(study, storms, which, u)}
   <table class="readings"><thead><tr><th>Storm</th><th>Within ±30%</th><th>MAE</th></tr></thead><tbody>
   ${study.folds
     .map((f) => {
       const m = f[test].summary
       return `<tr><th><button class="link" data-storm="${f.heldOut}">${f.heldOut}</button></th><td>${m.depthHits} / ${m.count}</td><td>${u.d(m.mae)}</td></tr>`
     })
     .join('')}</tbody></table>
   <p>MAE is mean absolute peak error. A missing November profile at Liberty Avenue contributes no score.</p>
   ${row('Peaks within ±30%', percent(p.depthFraction, 1))}
   ${row('Timing within ±15 min', percent(p.timeFraction, 1))}
   ${row('Pooled curve fit', efficiencyText(p.nse))}
   ${row('Fit within profiles', efficiencyText(curves.withinNse))}
   <p id="within-fit">The pooled score compares all readings to one mean. The second uses a separate mean for each flood at each sensor. On ${curves.worse} of ${curves.scored} profiles, a flat line at that profile’s measured mean beat the model on squared error.</p>
   <p>${p.depthPass ? 'The peak target was met.' : 'The peak target was missed.'} A spatially uniform rain estimate and simplified drainage can miss the timing and recession. Use this for screening only.</p>
   ${held ? typicalPeak(study, u) : ''}
   ${evidenceFiles(mode)}
   ${foot('All pairs and tests', 'docs/VALIDATION.md')}`,
    }
  }
  return {
    title: 'Why leave a storm out?',
    body: `<p>Fitting and testing on the same floods can conceal errors. Each test chooses a drainage setting on the other storms before scoring this one.</p>
  <p>Training events · ${fold.train.join(', ')}<br>Held-out event · ${fold.heldOut}</p>
  ${row('Held out', modelName(fold.candidate, u))}
  ${row('Full fit', modelName(study.shipped, u))}
  <p>L0 removes water over connected pavement and roofs. L1 sends runoff through mapped inlets with a shared drainage limit. We searched ${study.settings} combinations of drainage assumptions using a fixed loss for peak, curve, timing and duration.</p>
  <p>${candidateKey(study.shipped) === candidateKey(fold.candidate) ? 'Both selections gave the same answer here. Identical curves use the same simulation. ' : ''}Calibration reports the fit to all events together. The replay and design use that all-storm model. A missing profile never counts as a dry street.</p>
  ${foot('Read the fixed protocol', 'docs/PROTOCOL.md')}`,
  }
}
