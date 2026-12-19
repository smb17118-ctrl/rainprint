import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { readPlans } from '../scripts/optimize.ts'
import { json, folder } from '../scripts/local-site.ts'
import type { Storm } from '../src/model/site.ts'
import { featured, live } from '../src/data.ts'
import type { Suite } from '../src/model/summary.ts'
import type { RecessionFile } from '../scripts/recession-study.ts'
import { Units, count, usGallonsPerM3 } from '../src/view/format.ts'

const remote = process.argv.includes('--live')
const server = remote
  ? undefined
  : await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1', open: false } })
const url = remote ? live : server!.resolvedUrls!.local[0]
const root = 'test-results/' + (remote ? 'live-' : '') + 'decision/'
mkdirSync(root, { recursive: true })
const suite = json<Suite>('results/suite.json')
const measured = json<Storm[]>(folder + 'storms.json')
const design = readPlans()
const source = json<RecessionFile>('results/recession.json')
function measures(id: string, plan: string) {
  const r = source.runs.find((x) => x.storm === id && x.plan === plan)!
  const v = r.samples.map((row) => row[0])
  const max = Math.max(...v)
  return {
    totalChange: r.samples[v.indexOf(max)][1] / r.samples[r.duration][1],
    adjacentChange: max / v[r.duration],
    rain: r.duration,
    peak: max,
    peakMinute: v.indexOf(max),
    end: v.at(-1)!,
    firstHours: v.slice(1, r.duration + 1).reduce((sum, y, i) => sum + (v[i] + y) / 120, 0),
    first: Math.max(...v.slice(0, r.duration + 1)),
    hours: v.slice(1).reduce((sum, y, i) => sum + (v[i] + y) / 120, 0),
  }
}
const events: Record<string, string> = {
  limited: 'Limited design',
  moderate: 'Moderate design',
  extreme: 'Extreme design',
  ida: 'Ida-like design',
  '2026-09-27': 'Sep 26, 2026',
  '2026-11-12': 'Nov 12, 2026',
  '2025-10-30': 'Oct 30, 2025',
  '2026-08-20': 'Aug 20, 2026',
  '2026-08-23': 'Aug 23, 2026',
}
const browser = await launch()
try {
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [1440, 900],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(90000)
    const faults: string[] = []
    page.on('pageerror', (e) => faults.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') faults.push(m.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) faults.push(r.url())
    })
    const at = (q: string) => page.locator(q)
    const click = (q: string) => at(q).first().click()
    const shot = async (id: string) => {
      await page.screenshot({ path: root + width + '-' + id + '.png' })
      const overflow = await at(
        'dialog[open],#dialog-body,dialog[open] details[open],dialog[open] table',
      ).evaluateAll((nodes) => nodes.map((n) => n.scrollWidth - n.clientWidth))
      assert(
        overflow.every((n) => n <= 1),
        id + ' horizontal overflow ' + overflow,
      )
      assert.deepEqual(faults, [])
    }
    await page.goto(url + '?still=1&flat=1')
    await at('#app[data-ready]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await click('#tab-fix')
    const u = new Units()
    assert(suite.complete)
    const order = [featured, ...Object.keys(events)]
    assert.deepEqual(order.slice().sort(), suite.stormIds.slice().sort())
    for (const id of order) {
      const sample = (key: string) => suite.models.find((m) => m.storm === id && m.plan === key)!
      const b = sample('base'),
        a = sample('showcase'),
        g = sample('grey')
      if (id !== featured) {
        await click('#storm-button')
        await click('dialog [data-storm="' + id + '"]')
        await at('#storm-button').waitFor()
        await page.waitForFunction(
          (expected) => document.querySelector('#storm-button b')?.textContent === expected,
          events[id],
        )
      }
      if (id === featured) await click('[data-plan="showcase"]')
      await at('[data-plan="showcase"][aria-pressed="true"]').waitFor()
      await at('#comparison:visible').waitFor()
      if (id === 'extreme' || id === '2026-09-27') {
        await click('#units')
        u.metric = !u.metric
      }
      const q = (n: number) => {
        const d = Math.round(Math.abs(n) * (u.metric ? 1 : usGallonsPerM3))
        return (n < 0 && d ? '−' : '') + count(d)
      }
      await click('#compare-design')
      const head = at('.budget-choice')
      await head.waitFor()
      await shot(id + '-top')
      const answers = await head.locator('.pair strong').allInnerTexts()
      if (id === 'extreme') assert.deepEqual(answers, ['Sewer', 'Surface', 'Sewer'])
      if (id === featured) assert.deepEqual(answers, ['Surface', 'Surface', 'Sewer'])
      if (id === '2026-09-27') assert.deepEqual(answers, ['Neither', 'Neither', 'Unresolved'])
      const observation = measured.find((s) => s.id === id)?.observations[0]
      const dry = b.deepest[0] === 0 && (observation?.peakIn ?? 0) > 0
      assert.equal(await head.getAttribute('data-sensor'), '0')
      assert.equal(await at('.dry-warning').count(), Number(dry))
      assert.equal(answers[2] === 'Unresolved', dry)
      if (id === '2026-08-23') {
        assert.equal(b.deepest[0], 0)
        assert(!observation)
        assert.equal(answers[2], 'Neither')
      }
      const flagged = [a, g].filter((plan) => {
        const jump = b.impact.firstContact[1] - plan.impact.firstContact[1]
        const total = b.impact.damage[1] - plan.impact.damage[1]
        return Math.abs(jump) > Math.abs(total - jump)
      })
      assert.equal(await at('.loss-warning').count(), Number(flagged.length > 0))
      if (flagged.length) {
        const expect =
          flagged.length === 2 ? 'both plans' : flagged[0] === a ? 'the surface plan' : 'the sewer plan'
        assert((await at('.loss-warning').innerText()).includes(expect))
        await at('.loss-warning').evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await shot(id + '-loss')
        await at('.budget-choice').evaluate((el) => el.scrollIntoView({ block: 'center' }))
      }
      assert.equal(
        await at('.interval-warning').count(),
        Number(b.peakMinute === b.window.minutes && b.kpi.harmful > 0) +
          [a, g].filter((m) => u.v(m.window.largestIncrease) !== u.v(0)).length,
      )
      await click('.time-study summary')
      const sheet = at('.time-study')
      const lines = await sheet
        .locator('tbody tr')
        .evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].map((t) => t.innerText)))
      assert.deepEqual(lines, [
        [a, g].map((m) => String(m.peakMinute)),
        [a, g].map((m) => q(b.kpi.harmful - m.kpi.harmful)),
        [a, g].map((m) => q(m.window.atBasePeak)),
        [a, g].map((m) => q(b.window.volumeHours - m.window.volumeHours)),
      ])
      await sheet.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await shot(id + '-time')
      await click('.time-study summary')
      const added = at('.rain-study')
      if (source.runs.some((x) => x.storm === id)) {
        await at('.rain-study summary').focus()
        await page.keyboard.press('Enter')
        assert(await added.evaluate((e) => (e as HTMLDetailsElement).open))
        const base = measures(id, 'base')
        const alternatives = ['showcase', 'grey'].map((plan) => measures(id, plan))
        await added.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await shot(id + '-follow')
        const readings = await added
          .locator('tbody tr')
          .evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].map((t) => t.innerText)))
        assert.deepEqual(readings, [
          alternatives.map((x) => String(x.peakMinute)),
          alternatives.map((x) => q(base.first - x.first)),
          alternatives.map((x) => q(base.peak - x.peak)),
          alternatives.map((x) => q(base.firstHours - x.firstHours)),
          alternatives.map((x) => q(base.hours - x.hours)),
        ])
        const copy = await added.innerText()
        if (id === 'extreme')
          assert(
            copy.includes(
              'The surface plan saves more volume-hours in the first hour. The sewer plan leads from minute ',
            ),
          )
        assert(copy.includes('at minute ' + base.peakMinute))
        for (const ratio of [base.totalChange, base.adjacentChange])
          assert(
            copy.includes(
              (ratio >= 1 ? 'rose by ' : 'fell by ') + (100 * Math.abs(ratio - 1)).toFixed(1) + '%',
            ),
          )
        assert(copy.includes(((base.end / base.peak) * 100).toFixed(1) + '%'))
        assert((await added.locator('a').getAttribute('href'))?.endsWith('/docs/AFTER_RAIN_RESULTS.md'))
        await click('.rain-study summary')
      } else assert.equal(await added.count(), 0)
      await click('.price-study summary')
      const price = at('.price-study')
      await price.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await shot(id + '-prices')
      const values = await price
        .locator('table')
        .last()
        .locator('tbody tr')
        .evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].map((c) => c.innerText)))
      assert.equal(values.length, 3)
      for (const [i, v] of values.entries()) {
        for (const [j, option] of [a, g].entries()) {
          const cost = design.options.find((o) => o.id === option.plan)!.cost.capital[i]
          const expected =
            (((b.kpi.harmful - option.kpi.harmful) * 1e6) / cost) * (u.metric ? 1 : usGallonsPerM3)
          const actual = Number(v[j].replaceAll(',', '').replace('−', '-'))
          assert(Math.abs(expected - actual) <= 0.051)
        }
      }
      if (id === featured) assert((await price.innerText()).includes('104.1%'))
      if (id === '2026-09-27')
        assert((await price.innerText()).includes('positive reduction from both'))
      await click('.price-study summary')
      if (id === '2026-09-27') {
        await click('.budget-study summary')
        const chart = at('.budget-plot')
        await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        assert((await chart.getAttribute('aria-label'))?.includes('in UTC'))
        assert((await chart.textContent())?.includes('Additional checks · UTC start'))
        assert((await chart.textContent())?.includes(id))
        await shot(id + '-all')
        await click('.budget-study summary')
      }
      await click('#close')
      if (id === 'extreme') {
        await click('#open-report')
        const report = page.frameLocator('#print-page')
        const performance = report.locator('.p4')
        await performance.waitFor()
        const url = await performance.locator('a').getAttribute('href')
        assert(url?.endsWith('/docs/AFTER_RAIN_RESULTS.md'))
        assert((await report.locator('.p1').innerText()).includes('Later pools can grow.'))
        await click('#close')
        await click('#tab-prove')
        assert((await at('#detail .peaks').innerText()).toLowerCase().includes('one-hour peak'))
        const follow = at('#detail a[href$="/docs/AFTER_RAIN_RESULTS.md"]')
        await follow.scrollIntoViewIfNeeded()
        assert.equal(await follow.getAttribute('href'), url)
        await shot(id + '-prove')
        await click('#tab-fix')
      }
      console.log(width, id, u.volume, answers.join(', '), 'verified against saved moments')
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server?.close()
}
