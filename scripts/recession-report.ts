import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import {
  analyze,
  switchMinute,
  forDisplay,
  digestPath,
  figurePath,
  articlePath,
  labels,
  rate,
  type Cases,
  type Event,
  type Layout,
} from './recession-results.ts'
import { figure } from './recession-figure.ts'
import { thresholds } from '../src/model/hydrology.ts'

const num = (v: number, d = 1) =>
  v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })
const percent = (v: number, d = 1) => num(100 * v, d) + '%'
const f = (v: number) => num(v)
const row = (...values: (number | string)[]) => '| ' + values.join(' | ') + ' |'
const amount = (v: number) => (v > 0 ? '+' + f(v) : f(v))
const preference = (a: number, b: number) => (a === b ? 'Even' : a > b ? 'Surface' : 'Sewer')
const cut = (e: Event, p: Layout, key: 'first' | 'all') => e.base[key].peak - p[key].peak
const winner = (e: Event, key: 'first' | 'all') =>
  preference(cut(e, e.showcase, key), cut(e, e.grey, key))
const margins = (e: Event, key: 'first' | 'all') => cut(e, e.showcase, key) - cut(e, e.grey, key)
const name = (e: Event) =>
  e.storm.id === 'ida' ? 'Ida-like' : e.storm.id[0].toUpperCase() + e.storm.id.slice(1)
function routing(e: Event) {
  const { run, all } = e.base
  const [u, v] = run.samples[e.rain],
    w = run.samples[all.minute][1]
  return row(
    name(e),
    num(v, 0),
    num(w, 0),
    amount(w - v),
    amount(all.peak - u),
    num(run.samples.at(-1)![1], 0),
  )
}
function overview(e: Event) {
  const { first, all } = e.base
  return row(
    name(e),
    rate(e),
    f(first.peak),
    f(all.peak),
    all.minute,
    all.minute - e.rain,
    percent(all.peak / first.peak - 1),
    f(all.end),
    percent(all.end / all.peak),
  )
}
function compare(e: Event) {
  const cells = (key: 'first' | 'all') => [
    f(cut(e, e.showcase, key)),
    f(cut(e, e.grey, key)),
    amount(margins(e, key)),
    winner(e, key),
  ]
  return row(name(e), ...cells('first'), ...cells('all'))
}
function integral(e: Event) {
  const cuts = (key: 'first' | 'all') => {
    const avoided = (p: Layout) => e.base[key].hours - p[key].hours
    const a = avoided(e.showcase),
      b = avoided(e.grey)
    return [f(avoided(e.starter)), f(a), f(b), preference(a, b)]
  }
  return row(name(e), ...cuts('first'), ...cuts('all'))
}
function profile(e: Event, layout: Layout) {
  const { run, first, all } = layout
  return row(
    name(e),
    labels[run.plan],
    f(first.peak),
    f(all.peak),
    all.minute,
    f(all.end),
    f(cut(e, layout, 'all')),
    f(e.base.run.samples[e.base.all.minute][0] - run.samples[e.base.all.minute][0]),
  )
}
function street(e: Event, layout: Layout) {
  const { run, street, primary } = layout
  return row(
    name(e),
    labels[run.plan],
    num(street.peak, 3),
    num(primary.peak, 3),
    primary.minute,
    num(primary.end, 3),
    num(e.base.primary.peak - primary.peak, 3),
  )
}
function check(e: Event, layout: Layout) {
  const { run, errors, gap } = layout
  return row(
    name(e),
    labels[run.plan],
    num(run.steps, 0),
    num(run.worstCFL, 6),
    percent(errors.raster, 4),
    percent(errors.primary, 4),
    percent(errors.volume, 4),
    percent(errors.terminal, 4),
    percent(errors.exposure, 4),
    num(gap, 2),
  )
}

export function article(events: Cases) {
  const layouts = events.flatMap((e) => e.layouts)
  const { rain, minutes } = events[0]
  const dry = minutes - rain
  const table = (fn: typeof profile) =>
    events.map((e) => e.layouts.map((layout) => fn(e, layout)).join('\n')).join('\n')
  const range = (fn: (e: Event) => number, fmt: (n: number) => string) => {
    const v = events.map(fn)
    return fmt(Math.min(...v)) + ' to ' + fmt(Math.max(...v))
  }
  const cases = (list: Cases) =>
    new Intl.ListFormat('en-US').format(
      list.map((e) => (e.storm.id === 'ida' ? 'Ida-like' : name(e).toLowerCase())),
    )
  const tally = (n: number) => (n === events.length ? 'all ' + n : n + ' of ' + events.length)
  const changed = events.filter((e) => winner(e, 'first') !== winner(e, 'all'))
  const shift =
    changed.length === 0
      ? 'Within each storm, extending the window leaves the ranking by peak reduction unchanged.'
      : 'The ranking by peak reduction changes in the ' + cases(changed) + ' cases.'
  const close = events
    .slice()
    .sort((a, b) => Math.abs(margins(a, 'all')) - Math.abs(margins(b, 'all')))[0]
  const maxDiff = Math.max(...layouts.map((m) => m.gap))
  const worst = layouts.reduce((a, b) => (a.gap >= b.gap ? a : b))
  const after = events.filter((e) => e.base.all.minute > e.rain).length
  const rise = range((e) => e.base.all.minute - e.rain, String)
  const below = events.filter((e) => e.base.primary.minute > e.rain).length
  const cell = thresholds[1] * events[0].base.run.dx ** 2
  const durationLead = (e: Event, key: 'first' | 'all') =>
    preference(e.grey[key].hours, e.showcase[key].hours)
  const flips = events.filter((e) => durationLead(e, 'first') !== durationLead(e, 'all'))
  const across = flips.length
    ? 'The ranking by volume-hours changes in the ' + cases(flips) + ' cases.'
    : 'The plan cutting more volume-hours keeps that lead in each storm.'
  const reversals = events.filter(
    (e) => winner(e, 'all') !== preference(e.grey.all.hours, e.showcase.all.hours),
  )
  const durationMessage = reversals.length
    ? 'The duration measure and peak measure favor different plans in the ' +
      cases(reversals) +
      ' cases.'
    : 'Both extended measures favor the same plan within each storm.'
  return `# How much water remains after the rain stops?

In ${tally(after)} design storms, the baseline volume of deep water beside buildings peaked **${rise} minutes after the rain stopped**. At minute ${minutes}, ${range(
    (e) => e.base.all.end / e.base.all.peak,
    (v) => percent(v),
  )} of that maximum remained.

${shift} ${across}

These are additional model runs. The [original comparison](DESIGN_RESULTS.md) stops at the end of the design rainfall. We kept the plans, drainage parameters and 4 m mesh fixed, then allowed each adaptive GPU run to continue for ${dry} minutes with no rain. All differences on this page pair GPU runs. The [analysis plan](AFTER_RAIN.md) was recorded before the extensions. We did not change the search or the field scores.

![Four design storms shown as curves of deep water beside buildings and reductions at the same minute, with the end of rainfall marked.](media/after-rain.svg)

The left column shows the simultaneous volume at least one foot deep beside buildings. It can grow while total water falls as water moves to low streets. The right column subtracts the plan volume from the unmodified case at each minute. A dip below zero means that more water met the exposure criterion with the plan. Neither curve measures inflow to a building.

## Does the hour include the peak?

The first two volume columns compare the maximum through minute ${rain} with the maximum through minute ${minutes}. Delay is measured from the end of rainfall. The last column divides the final exposure by the extended peak. Water can move into or out of the counted cells. These ratios cannot track the fate of particular drops.

| Design | in/h | First hour, m³ | Full window, m³ | Peak min | Delay, min | Increase | End, m³ | Remaining |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${events.map(overview).join('\n')}

### What changes while the site drains?

Compare the unmodified site at the end of rain with the same site at the peak of exposure. **Surface water** includes all modeled overland water. **Exposure** counts only deep perimeter cells. Both use cubic meters. A fall in the first quantity can coincide with a rise in the second. Routing concentrates water in low points, and the full depth of a perimeter cell enters the exposure count when it crosses the threshold.

| Design | Surface at rain end | Surface at exposure peak | Change in surface | Change in exposure | Surface at end |
| --- | ---: | ---: | ---: | ---: | ---: |
${events.map(routing).join('\n')}

These changes do not give individual outlet flows. A full water budget would also track storage, infiltration, boundary flow and drainage during the dry period.

## Does a longer window change the choice?

For each option, subtract its maximum from the unmodified maximum within that window. A larger positive cut is favorable. Each margin gives the surface and roof cut minus the sewer cut, in cubic meters. The capital budgets match at middle prices. Annual maintenance differs.

| Design | Surface, 1 h | Sewer, 1 h | Margin | Larger cut | Surface, 3 h | Sewer, 3 h | Margin | Larger cut |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
${events.map(compare).join('\n')}

The ${name(close)} case has the smallest margin over the extended window. The absolute gap is **${f(Math.abs(margins(close, 'all')))} m³**, or ${percent(Math.abs(margins(close, 'all')) / close.base.all.peak, 3)} of baseline peak exposure. One fully open perimeter cell crossing the one-foot threshold contributes about ${num(cell, 2)} m³ at entry. Small differences can depend on how a curb, inlet or wet cell is represented. The arithmetic ordering alone cannot justify a construction decision.

### Count the hours of exposure

The trapezoidal integral uses each minute from zero through the specified horizon. Each reduction subtracts the integral of the plan from the baseline integral. A sustained reduction counts more than a brief one of equal size. These quantities have units of m³·h. ${durationMessage}

Each column gives the cut since the start of the storm. The two full-budget options are compared in the last column for each window. The longer period includes the first hour.

| Design | Starter, 1 h | Surface, 1 h | Sewer, 1 h | Larger cut | Starter, 3 h | Surface, 3 h | Sewer, 3 h | Larger cut |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
${events.map(integral).join('\n')}

${flips
  .map((e) => {
    const marginal = (p: Layout) =>
      e.base.all.hours - p.all.hours - (e.base.first.hours - p.first.hours)
    return (
      '**' +
      name(e) +
      '**. During the dry period alone, the surface plan avoided ' +
      f(marginal(e.showcase)) +
      ' m³·h and the sewer plan avoided ' +
      f(marginal(e.grey)) +
      ' m³·h. The ' +
      durationLead(e, 'first').toLowerCase() +
      ' plan led at the end of the first hour. The ' +
      durationLead(e, 'all').toLowerCase() +
      ' plan led from minute **' +
      switchMinute(e) +
      '** onward.'
    )
  })
  .join('\n\n')}

The crossover minute is the first whole minute after which the same option stays ahead in cumulative exposure avoided through the end of the run. It depends on these particular layouts and the assumed availability of downstream capacity.

### Check the timing of each layout

All volumes below are in m³. The last columns compare two definitions. **Peak cut** subtracts the separate peaks. **Simultaneous cut** compares the two runs at the unmodified peak minute. The starter is a smaller phase of the surface plan. Its budget differs.

| Design | Layout | First hour | Full window | Peak min | End | Peak cut | Simultaneous cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
${table(profile)}

### Check the low street

At 183rd St and 90th Ave, the baseline street depth peaks after the rain in ${tally(below)} cases. Depths below are modeled meters above the street at this one sensor location. The last column subtracts the plan’s full-window maximum depth from the baseline maximum. Design rain has no paired observation. See [observed events](VALIDATION.md) for the size and direction of errors against FloodNet.

| Design | Layout | First hour, m | Full window, m | Peak min | End, m | Peak cut, m |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
${table(street)}

## How closely does the first hour reproduce the reference?

All ${layouts.length} runs passed the [predeclared numerical checks](AFTER_RAIN.md). There were zero positivity clips. The largest absolute departure in deep water beside buildings was ${num(maxDiff, 2)} m³ in a first-hour minute (${worst.run.storm}, ${labels[worst.run.plan]}). This is a check of the implementation. It supplies no confidence interval for the two hours after rain.

The step count and maximum CFL cover the entire run. The remaining columns cover only the rainfall period. Map error is the summed absolute peak-depth difference divided by summed Float64 depth over the union of cells deeper than 5 cm. Street compares the primary depth peaks. Water and Exposure give the largest absolute minute error in each volume divided by the corresponding reference maximum. Cutoff compares total surface water at the last minute of rain. The final column shows the numerator of the exposure error.

| Design | Layout | Steps | CFL | Map | Street | Water | Cutoff | Exposure | Gap, m³ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${table(check)}

The follow-up has no independent Float64 replay or field measurements. It assumes no further rain, the same inlet capacity and no sewer surcharge returning to the street. Residual pools at minute ${minutes} do not establish a final drainage time. The results cannot extend the observed events, estimate a return period or show that a route is safe.

[Minute records and source fingerprints](../results/recession.json) · [Reproduce the experiment](AFTER_RAIN.md#reproduction) · [Verification code](../tests/recession.test.ts) · [Independent reader](../data-pipeline/check_after_rain.py) · [Limitations](LIMITATIONS.md)
`
}

export function release(events: Cases) {
  return new Map([
    [articlePath, article(events)],
    [figurePath, figure(events)],
    [digestPath, JSON.stringify(forDisplay(events), null, 2) + '\n'],
  ])
}
export function writeExtension() {
  for (const [file, value] of release(analyze())) writeFileSync(file, value)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeExtension()
