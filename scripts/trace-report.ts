/** Publish the sensor query, full tag census and event mass ledger side by
 * side. They refer to three different populations of water. */
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import type { analyze } from './attribute.ts'
import { bytes, json, localSite } from './local-site.ts'
import { covers, fates, type Rainprint } from '../src/model/rainprint.ts'
import { readPacked } from '../src/model/site.ts'
import { featured } from '../src/data.ts'
import { curve, sankey } from '../src/view/trace.ts'
import { Units, count, percent } from '../src/view/format.ts'
import { sum } from '../src/model/statistics.ts'
import { checkShares } from '../src/model/sample-check.ts'

export type Archive = ReturnType<typeof analyze>
export function archives() {
  return readdirSync('results')
    .filter((name) => /^trace-.*\.json$/.test(name))
    .sort()
    .map((name) => json<Archive>('results/' + name))
}
const fmt = (v: number) =>
  v.toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
const pct = (v: number) => percent(v, 1)
const columns = (cells: (string | number)[]) => '| ' + cells.join(' | ') + ' |'
const grid = (keys: string[], rows: (string | number)[][]) =>
  [columns(keys), columns(keys.map((_, i) => (i ? '---:' : '---'))), ...rows.map(columns)].join('\n')
const image = (r: Rainprint) => {
  const metric = new Units()
  metric.metric = true
  const part = (panel: string, x: number, y: number, width: number, height: number) =>
    panel
      .replace('<svg ', `<svg x="${x}" y="${y}" width="${width}" height="${height}" `)
      .replaceAll('& ', '&amp; ')
  const h = r.footprint.half
  const headline = h
    ? pct(h.area) + ' of the area supplied ' + pct(h.amount) + ' of this volume.'
    : 'No deep exterior water was tagged.'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="590" viewBox="0 0 1220 590" role="img" aria-labelledby="name details">
 <title id="name">Hollis, Queens · Two ways to account for the same rain</title>
 <desc id="details">At peak exposure, ${headline} At the end of the storm, tagged rainfall is divided between the surface, storage and soil, the sewer and the domain boundary.</desc>
 <rect width="1220" height="590" rx="18" fill="#0d1924"/>
 <g fill="#eff7fc" font-family="Arial, Helvetica, sans-serif">
 <g font-size="16" font-weight="bold" letter-spacing="1.7" fill="#87cde6"><text x="42" y="46">HOLLIS  /  ${r.storm}</text><text x="659" y="46">WHOLE STORM</text></g>
 <path d="M617 30 V555" stroke="#365061"/>
 <g font-size="27" font-weight="bold"><text x="42" y="91">Deep water beside buildings</text><text x="659" y="91">Where the rain ended up</text></g>
 <text x="42" y="147" font-size="21" fill="#ffcb80">${headline}</text>
 <text x="42" y="185" font-size="18" fill="#c6d8e7">The line adds blocks from highest to lowest yield per area.</text>
 ${part(curve(r), 25, 222, 565, 273)}
 ${part(sankey(r, metric), 645, 115, 552, 411)}
 <g font-size="16.5" fill="#c4d5e2"><text x="42" y="553">The diagonal shows an equal contribution per unit area.</text>
 <text x="659" y="543">¹ Includes infiltration. Paving includes streets.</text>
 <text x="659" y="566">Pervious includes rail. Percentages are of all rainfall.</text></g></g>
</svg>\n`
}
export function attributionReport() {
  const data = archives()
  const m = data.find((v) => v.storm === featured)
  if (!m) throw Error('Archive the featured storm before generating its report')
  const { grid: terrain } = localSite()
  const summary = readPacked<Rainprint>(bytes('trace-' + m.storm + '-sources.gz'))
  const { footprint, ledger } = summary
  const start = m.sites[0]
  const checks = m.sites.map((s) => [
    terrain.site.sensors[s.sensor].name,
    count(s.samples),
    s.blocks,
    ...s.byCover.map((k) => (s.samples ? pct(k / s.samples) : '—')),
    s.census.largestShareGap == null ? '—' : fmt(100 * s.census.largestShareGap),
  ])
  const view = m.sites.map((s) => [
    terrain.site.sensors[s.sensor].name,
    s.at,
    s.radius,
    count(s.census.samples),
    s.census.blocks,
    ...s.census.byCover.map((k) => (s.census.samples ? pct(k / s.census.samples) : '—')),
    s.census.median == null ? '—' : count(s.census.median),
  ])
  const rows = ledger.matrix.map((values, i) => [covers[i], ...values.map(fmt), fmt(sum(values))])
  const area = footprint.half
  const intro = area
    ? `At the worst minute, blocks covering **${pct(area.area)} of the domain** supplied **${pct(area.amount)} of the tagged deep water beside buildings**. The curve adds whole blocks in descending order of contributed volume per unit area.`
    : 'There was no tagged volume above the exposure threshold.'
  const title = terrain.site.sensors[0].name
  const matched = data.map((v) => {
    const usable = v.sites
      .map((s) => checkShares(s.byCover, s.census.byCover))
      .filter((c) => c !== null)
    return { storm: v.storm, usable }
  })
  const valid = matched.flatMap((r) => r.usable)
  const discrepancies = valid.filter((c) => c.disjoint).length
  const tied = valid.filter((c) => c.tie).length
  const body = `# Where the water came from

Generated by \`npm run report\` from [the ${featured} accounting record](../results/trace-${featured}.json) and the two matching [scenario archives](../public/scenarios/hollis). The [methods](METHODS.md) describe the rain tags, building perimeter test and fate probabilities.

${intro}

![Cumulative contribution from source blocks and end-of-storm destinations](media/rainprint.svg)

## A street and a minute

Open [the twin](https://smb17118-ctrl.github.io/rainprint/) and press **Trace this flood**. At ${title}, ${count(start.census.samples)} rain tags were on the surface within ${start.radius} m of the gauge at minute ${start.at}. The query follows simulated water. FloodNet measures depth at the street. Its instruments cannot verify where the water originated.

${grid(['Sensor', 'Minute', 'Radius m', 'Tags', 'Blocks', ...covers, 'Median m'], view)}

The sensor queries use the time nearest each recorded peak. Where no profile exists, the query uses the simulated peak exposure minute. Median distance is straight-line separation from the rain cell to the selected point. The browser increases its search radius in stages on a sparse sample. Nearby wet cells can be on opposite sides of an obstruction.

## How much does path sampling change a spot estimate?

The rows above count **every** tag in each sensor circle. The browser can also query any map location and time using a smaller, downloadable set of paths. We repeated the same four queries with just those paths. The gap is the largest absolute difference across the three surface shares, in percentage points. The time, center and radius are identical within each pair.

${grid(['Sensor', 'Sampled tags', 'Blocks', ...covers, 'Max gap, points'], checks)}

The full simulation released **${count(m.tags)}** equal-volume tags. A reproducible probability sample of ${count(m.samples)} tags was drawn without looking at their fate. Only ${count(m.stored)} had a surface position at a recorded instant. The paths connect saved positions, so they can miss turns between frames. The sensor peak summaries include the full counts in a separate table. Other spot estimates use all sampled tags in the circle. The map draws a subset of paths favoring longer trips. Small samples can miss source blocks or change their apparent rank. These differences measure sampling within one model run. They exclude rainfall and routing uncertainty.

## Does sampling change which surface leads?

In **${discrepancies} of ${valid.length}** matched circles, the path sample and the full count have no leading surface in common. **${tied}** comparisons have a tie for the lead in at least one count. Each leader includes all covers with the highest count. A tie can also be a mismatch if the two sets do not overlap.

${grid(
  ['Event', 'Pairs', 'Different leaders', 'Ties', 'Worst gap, points'],
  matched.map(({ storm, usable }) => [
    '[' + storm + '](../results/trace-' + storm + '.json)',
    usable.length,
    usable.filter((c) => c.disjoint).length,
    usable.filter((c) => c.tie).length,
    usable.length ? fmt(100 * Math.max(...usable.map((c) => c.gap))) : '—',
  ]),
)}

Each comparison uses the same radius, location and stored minute. The worst gap is the largest absolute difference for any of the three surface shares, in percentage points. Empty counts cannot identify a leading surface and are excluded. The search radius itself depends on the sampled paths. These are descriptive checks at sensor sites. They give no confidence limit for an arbitrary click and cannot validate origins in the street.

For a sensor peak, open **See every block** to compare the full and sampled shares. At other points that list shows how many tags separate the leading covers. Clicking a nearby puddle can include water from a different street.

## Exposure across the neighborhood

Peak exposure occurs at minute **${m.minute}**. Count water at least 12 inches deep on open ground beside a building. A shared cell counts once. Of all released tags, ${count(footprint.contributors)} qualified at this instant. They represented **${fmt(m.estimated)} m³** against the solver's **${fmt(m.reference)} m³**. The signed difference relative to the solver was ${m.error === null ? 'undefined' : percent(m.error, 2)}. This compares tag volume with the numerical water depth. The [field validation](VALIDATION.md) addresses a different question.

${grid(
  ['Origin surface', 'Attributed m³', 'Share'],
  covers.map((cover, i) => [
    cover,
    fmt(m.byCover[i]),
    m.estimated ? pct(m.byCover[i] / m.estimated) : '—',
  ]),
)}

## Accounting for every drop

The whole-storm matrix covers **all** rain, including tags that never reached a building. Each entry is a volume in m³. Storage and soil include water retained below the surface plus water that percolated away. Independent rounding can affect the last decimal place.

${grid(['Origin', ...fates, 'Total'], [...rows, ['All tags', ...ledger.totals.map(fmt), fmt(sum(ledger.totals))], ['Water solver', ...ledger.reference.map(fmt), fmt(sum(ledger.reference))]])}

## Archived events

${grid(
  ['Event', 'Peak minute', 'Solver m³', 'Tag m³', 'Signed error', 'Area for half', 'Largest fate gap'],
  data.map((v) => [
    '[\u0060' + v.storm + '\u0060](../results/trace-' + v.storm + '.json)',
    v.minute,
    fmt(v.reference),
    fmt(v.estimated),
    v.error === null ? '—' : percent(v.error, 2),
    v.half ? pct(v.half.area) : '—',
    percent(v.ledger.largestFraction, 3),
  ]),
)}

The area column is the smallest cumulative area along the ranked curve that reaches half the exposed volume. The last column is the largest absolute destination difference divided by total rain. The exposure error instead uses the exposed volume as its denominator. A small volume can have a large relative error.

Tags describe where modeled water originated under one set of conditions. They do not assign responsibility or predict a project's effect. [The siting experiment](DESIGN_RESULTS.md) measures changes with a separate hydraulic simulation for every accepted step.
`
  return { body, figure: image(summary) }
}
export function writeTraceReport() {
  if (!existsSync('results/trace-' + featured + '.json')) return
  const { body, figure } = attributionReport()
  writeFileSync('docs/TRACE.md', body)
  writeFileSync('docs/media/rainprint.svg', figure)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeTraceReport()
