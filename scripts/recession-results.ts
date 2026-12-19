/** Rebuild every post-rain statistic from the published minute records.
 * Do not pool the reference and GPU runs when forming a plan difference. */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { designStorms } from '../src/model/hydrology.ts'
import { keys } from '../src/model/portfolios.ts'
import type { Run } from '../src/model/simulate.ts'
import { experiments } from './reference-suite.ts'
import { digestBytes, studySource } from './recession-source.ts'
import { folder, json } from './local-site.ts'
import {
  checkContinuation,
  columns,
  type RecessionCase,
  type RecessionFile,
} from './recession-study.ts'

export const resultsPath = 'results/recession.json'
export const digestPath = 'results/after-rain.json'
export const figurePath = 'docs/media/after-rain.svg'
export const articlePath = 'docs/AFTER_RAIN_RESULTS.md'
export const labels = { base: 'Baseline', starter: 'Starter', showcase: 'Surface', grey: 'Sewer' }

function series(run: RecessionCase, last: number, channel: number) {
  const v = run.samples.slice(0, last + 1).map((sample) => sample[channel])
  const peak = Math.max(...v)
  return {
    peak,
    minute: v.indexOf(peak),
    end: v[last],
    hours: (v.reduce((sum, x) => sum + x, 0) - (v[0] + v[last]) / 2) / 60,
  }
}
function compute(run: RecessionCase) {
  const rainfall = run.duration,
    end = rainfall + run.following
  const first = series(run, rainfall, 0),
    all = series(run, end, 0)
  const primary = series(run, end, 2)
  const street = series(run, rainfall, 2)
  return { run, first, all, street, primary }
}
export function analyze(file = json<RecessionFile>(resultsPath)) {
  assert.deepEqual(file.columns, columns, 'Check post-rain channel order')
  const storms = designStorms()
  const jobs = experiments(
    ['base', ...keys],
    storms.map((s) => s.id),
  )
  assert.equal(file.runs.length, jobs.length, 'Require an extension for each layout and storm')
  const rows = jobs.map(({ name, job }) => {
    const run = file.runs.find((r) => r.plan === name && r.storm === job.storm)
    assert(run, 'No post-rain series for ' + name + ' / ' + job.storm)
    assert.equal(run.source, studySource(job), 'Rebuild the continuation with the current inputs')
    assert.match(run.raster, /^[0-9a-f]{64}$/)
    const bytes = readFileSync(folder + name + '-' + job.storm + '.json')
    assert.equal(run.replay, digestBytes(bytes), 'Reference changed for ' + name + ' / ' + job.storm)
    const ref = JSON.parse(bytes.toString('utf8')) as Run
    const errors = checkContinuation(run, ref)
    const values = compute(run)
    const gap = Math.max(...ref.series.map((row, t) => Math.abs(row.harmful - run.samples[t][0])))
    return { ...values, errors, gap, cpu: ref.kpi.harmful }
  })
  return storms.map((storm) => {
    const find = (plan: RecessionCase['plan']) => {
      const result = rows.find((x) => x.run.storm === storm.id && x.run.plan === plan)!
      assert.equal(result.run.duration, storm.rain.length)
      return result
    }
    const base = find('base'),
      starter = find('starter'),
      showcase = find('showcase'),
      grey = find('grey')
    const layouts = [base, starter, showcase, grey]
    const { duration: rain, following } = base.run
    const minutes = rain + following
    return { storm, base, starter, showcase, grey, layouts, rain, minutes }
  })
}
export type Cases = ReturnType<typeof analyze>
export type Event = Cases[number]
export type Layout = Event['base']
export const rate = (event: Event) => (event.storm.mm / 25.4).toFixed(2)
/** When the two reporting horizons disagree, find the first whole
 * minute after the last tie or opposing lead. Compare the cumulative
 * integrals through each minute. An instantaneous crossing is different. */
export function switchMinute(e: Event) {
  const { showcase, grey, rain } = e
  const sign = Math.sign(grey.all.hours - showcase.all.hours)
  if (!sign || Math.sign(grey.first.hours - showcase.first.hours) !== -sign) return null
  const a = showcase.run.samples,
    g = grey.run.samples
  let sum = 0,
    last = rain
  for (let t = 1; t < g.length; t++) {
    sum += (g[t - 1][0] - a[t - 1][0] + g[t][0] - a[t][0]) / 120
    if (t >= rain && Math.sign(sum) !== sign) last = t
  }
  assert(last < e.minutes, 'Numerical tie at the end of the dry window')
  return last + 1
}
export function forDisplay(events: Cases) {
  return events.map((event) => {
    const { storm, rain, minutes, base, showcase, grey } = event
    const select = (p: Layout) => ({
      peak: p.all.peak,
      minute: p.all.minute,
      first: p.first.peak,
      firstHours: p.first.hours,
      hours: p.all.hours,
      end: p.all.end,
    })
    return {
      id: storm.id,
      rain,
      minutes,
      reversal: switchMinute(event),
      base: {
        ...select(base),
        atRainEnd: base.run.samples[rain][0],
        siteAtRainEnd: base.run.samples[rain][1],
        siteAtExposurePeak: base.run.samples[base.all.minute][1],
      },
      surface: select(showcase),
      sewer: select(grey),
    }
  })
}
