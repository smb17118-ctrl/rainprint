import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { appCopy } from './copy.ts'
import { bindApp, Register, inputs, type Facts, type Usage } from './claims.ts'
import { prose, timedScript, verifyWords, copyFacts } from './writing.ts'
import { publications } from './public-facts.ts'
import { interfaceRecord } from './interface.ts'
import { live } from '../src/data.ts'
import { checkViewer } from './watch.ts'
import { checkLoop } from './loop-proof.ts'
import { fieldwork } from './fieldwork.ts'
import { analyze, digestPath, forDisplay } from './recession-results.ts'

const ledger = 'docs/claims.json'
const summary = 'results/interface.json'
const load = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const book = <T>(file: string) => JSON.parse(load(file)) as T
const encode = (v: unknown) => JSON.stringify(v, null, 2) + '\n'
const releaseFiles = ['README.md', 'submission/DEVPOST.md', 'submission/script.md'] as const
type Medium = (typeof releaseFiles)[number]
type Film = { cues: { start: string; end: string; copy: string }[]; seconds: number; fps: number }
const runtime = {
  scope:
    'Literal UI, README, Devpost and video copy are indexed by file and line. Live chart ticks, user edits, synthetic design inputs and sensor values are outputs, described below by the series or function that generates them.',
  changeMap:
    'results/interface.json#/configuration/changeKey sets the cutoff and colors. The replay interpolates the paired centimetre rasters at the selected time. The point readout uses the containing cell. Building and damage estimates use the run records.',
  precipitation:
    'results/interface.json#/events. Rain profiles and reported depths use the exact storms.json archive pinned by results/inputs.json#/processed/storms.json. Display clocks use America/New_York or elapsed minutes for design events.',
  geometry:
    'results/domain.json and results/inventory.json, plus the site and grid hashes in results/inputs.json. Cell positions, block numbers, asset IDs and projection coordinates come from those files.',
  continuation:
    'results/after-rain.json reports the original and extended GPU maxima, first minute at the maximum, final exposure, volume at rainfall cutoff, total surface water at both endpoints of the peak delay and volume-hours in both windows. If the ordering by integrated volume changes, reversal is the first minute after the last tie or opposite ordering. scripts/recession-results.ts reconstructs it from results/recession.json, checks rainfall-period agreement and matches the source and reference fingerprints. The extra table in src/view/window.ts subtracts only like-for-like GPU runs. The originally recorded reference window remains in the main table.',
  reference:
    'results/suite.json#/models. Each row pins a complete time series and map with separate dataHash and mapHash. tests/suite.test.ts checks decoded cells against offset-corrected hydrographs and verifies every reported maximum and budget.',
  evaluation:
    'results/validation-inputs.json and results/validation.json. The withheld, calibration, control and forcing results are distinct. No empty sensor is scored as zero. results/peak-check.json compares each withheld prediction with the median at the same sensor across the other training storms. src/model/profile-fit.ts uses the paired counts, observation moments, squared errors and individual efficiencies in each results/validation.json group to compare fit within and across profiles. The sensor table reads the selected group’s sensors and pairs, selects the lowest depthFraction and counts negative peak errors. src/model/observation-files.ts joins pairs to QC observations by event and site and linearly interpolates the paired model series at their original timestamps.',
  solver:
    'results/analytical.json, results/budget.json, results/tagging.json, results/gpu.json and results/gpu-l1.json. See the benchmark report for acceptance limits and the separate full-grid experiment.',
  rainprint:
    'results/trace-<event>.json records the all-tag accounting and the hash of sampled trajectories. Queries use src/model/tracks.ts. src/model/sample-check.ts compares sample and census shares from the same sensor ring and minute, retains ties and reports the largest absolute difference in percentage points. For sampled clicks it counts tags between first and second place. Live requests recompute a finite sample, with time, sample size and radius on screen.',
  stages:
    'results/suite.json has the peak exposed volumes at each budget. src/model/budget-rows.ts differences the baseline and starter for the first stage, then the starter and full plan for the expansion. The May share in results/interface.json is the first reduction divided by the full reduction. Costs are the paired estimates in results/optimizer.json.',
  impacts:
    'results/suite.json#/models/*/impact. For each opening, damage and firstContact hold the original loss and the one-sided intercept contribution. Subtract plan from baseline before rounding. src/model/impact.ts returns the depth remainder. paired.changes counts lower and higher residential peaks at overlapping thresholds from src/model/parameters.json#/impact/peakChange. Deep subsets reach the middle exposure threshold in either run. These are aggregate footprint comparisons.',
  fieldChecks:
    'results/fieldwork.json counts distinct building footprints and edge-connected garden and sewer patches in the selected plans. src/model/fieldwork.ts uses the same rule for arbitrary user plans in the report, GeoJSON and CSV.',
  capitalComparison:
    'results/suite.json#/models and results/optimizer.json#/options. Equal-budget bars subtract each plan’s peak deep volume beside buildings from the matching baseline at the same resolution. The live chart converts cubic meters to gallons when requested. results/suite.json#/models/*/window stores the deep-water volume integral over minute intervals, the two changes at shared peak times and the largest increase. tests/window-exposure.test.ts reconstructs them from the public replays. In src/model/price-cases.ts the peak cuts divided by each stored capital amount and scaled to results/interface.json#/design/priceUnit yield the price comparisons. The equal-value ratio divides two positive cuts. Annual amounts are separate sums of the maintenance lines.',
  placement:
    'results/optimizer.json and results/placements.json. Every dot in the control figure is one sample. The site and unit-price checks reprice the stored plans. User paintings are priced from the same parameter register.',
  previews:
    'Live counts and monetary changes depend on user input. src/model/metrics.ts, impact.ts, practices.ts and optimize.ts compute them. The reference grid never inherits results from user edits.',
  units:
    'results/interface.json#/configuration. Metric storage uses m³. US display multiplies by usGallonsPerM3 and rounds to whole gallons. Sensor depth divides metres by 0.0254 for inches. Tooltips specify local precision.',
  video:
    'results/film.json records the cue boundaries and linked caption inputs. Dynamic numbers shown by the filmed interface use the same models, dates and display functions as the live application. The film player reuses these labels, cue times, lines and the verified duration. The public page is compared with the script in full. results/gallery.json binds the README animation to a point, minute, radius, path archive, sampled counts and displayed shares. scripts/loop-proof.ts reconstructs those shares.',
}
type Ledger = {
  publications: typeof publications
  facts: Facts
  ui: Usage[]
  media: Record<Medium, Usage[]>
  runtime: typeof runtime
}
function filmCopy(r: Register) {
  const file = 'submission/script.md'
  const film = book<Film>('results/film.json')
  const seconds = (t: string) => {
    assert(/^\d+:\d\d$/.test(t) && Number(t.split(':')[1]) < 60, 'Invalid film time ' + t)
    return Number(t.split(':')[0]) * 60 + Number(t.split(':')[1])
  }
  let end = 0
  for (const cue of film.cues) {
    assert.equal(seconds(cue.start), end, 'Gap or overlap in video cues')
    end = seconds(cue.end)
    assert(end > seconds(cue.start))
  }
  assert(film.seconds === end && end > 0 && end <= 180)
  const script = timedScript(film.cues, r)
  const body =
    '# Rainprint · caption script\n\n' + script.map((c) => c.text).join('\n') + '\n\n' + live + '\n'
  const uses = script.map(({ usage }, i) => ({ ...usage, file, line: i + 3 }))
  verifyWords(file, body, uses, r)
  return { body, uses }
}

export function update() {
  const uiRecord = interfaceRecord()
  const other = inputs()
  const custodian = new Register((file) => (file === summary ? uiRecord : other(file)))
  const ui = bindApp(appCopy(), custodian)
  const readme = prose(load('.agent/readme.in'), custodian, 'README.md')
  const devpost = prose(load('.agent/devpost.in'), custodian, 'submission/DEVPOST.md')
  const film = filmCopy(custodian)
  const media = {
    'README.md': readme.uses,
    'submission/DEVPOST.md': devpost.uses,
    'submission/script.md': film.uses,
  }
  const record: Ledger = { publications, facts: custodian.facts, ui, media, runtime }
  // All private templates must resolve before updating any output.
  const files = [readme, devpost, film]
  for (const [i, file] of releaseFiles.entries())
    verifyWords(file, files[i].body, media[file], custodian)
  writeFileSync(summary, encode(uiRecord))
  for (const [i, file] of releaseFiles.entries()) writeFileSync(file, files[i].body)
  writeFileSync(ledger, encode(record))
  checkViewer(true)
}

export function check() {
  const record = book<Ledger>(ledger)
  const r = new Register()
  assert.deepEqual(record.publications, publications, 'External citation changed')
  assert.deepEqual(record.runtime, runtime, 'Numeric output documentation changed')
  assert.deepEqual(book(summary), interfaceRecord(), 'Interface evidence is not current')
  assert.deepEqual(
    book(digestPath),
    forDisplay(analyze()),
    'Post-rain comparison differs from the simulation',
  )
  r.audit(record.facts)
  const ui = bindApp(appCopy(), r)
  assert.deepEqual(record.ui, ui, 'Untracked numeric interface copy')
  const cueSheet = filmCopy(r)
  checkViewer()
  checkLoop()
  assert.deepEqual(
    book('results/fieldwork.json'),
    fieldwork(),
    'Field checks differ from the selected cells',
  )
  assert.deepEqual(record.media['submission/script.md'], cueSheet.uses)
  let checked = 0,
    privateFiles = 0
  for (const file of releaseFiles) {
    const uses = record.media[file]
    assert(Array.isArray(uses) && uses.length, 'No evidence for ' + file)
    for (const use of uses)
      for (const id of use.claims) {
        if (id.startsWith('copy.')) {
          const spec = copyFacts[id.slice(5)]
          assert(spec, 'Unknown registered name ' + id)
          r.add(id, ...spec)
        }
      }
    const local = existsSync(file)
    if (!local && file.startsWith('submission/') && !existsSync('.agent/devpost.in')) {
      // Public checkouts intentionally omit handoff text. Resolve every stored
      // claim above. The local release check also verifies every occurrence.
      continue
    }
    const value = load(file)
    if (file === 'submission/script.md')
      assert.equal(value, cueSheet.body, 'Movie captions and script differ')
    checked += verifyWords(file, value, uses, r)
    if (file.startsWith('submission/')) privateFiles++
  }
  assert.deepEqual(r.facts, record.facts, 'The ledger has missing or unused fields')
  console.log(
    'Claim check passed.',
    Object.keys(r.facts).length,
    'fields,',
    ui.length,
    'interface fragments,',
    checked,
    'document numbers and',
    privateFiles,
    'private texts.',
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) update()
  check()
}
