import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { readPlans } from '../scripts/optimize.ts'
import { json } from '../scripts/local-site.ts'
import { featured, live } from '../src/data.ts'
import type { Suite } from '../src/model/summary.ts'
import { Units, count, usGallonsPerM3 } from '../src/view/format.ts'

const remote = process.argv.includes('--live')
const server = remote
  ? undefined
  : await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1', open: false } })
const url = remote ? live : server!.resolvedUrls!.local[0]
const root = 'test-results/' + (remote ? 'live-' : '') + 'decision/'
mkdirSync(root, { recursive: true })
const suite = json<Suite>('results/suite.json')
const design = readPlans()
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
    for (const id of [featured, 'extreme', '2026-11-12', '2026-09-27']) {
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
          id === 'extreme' ? 'Extreme design' : id === '2026-11-12' ? 'Nov 12, 2026' : 'Sep 26, 2026',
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
      if (id === '2026-09-27') assert.deepEqual(answers, ['Neither', 'Neither', 'Neither'])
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
      await click('#close')
      console.log(width, id, u.volume, answers.join(', '), 'verified against saved moments')
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server?.close()
}
