/** Exercise every saved storm and plan through the visible controls.
 * Keep the tab open across storms to exercise plan changes and replay eviction. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { json, localSite } from '../scripts/local-site.ts'
import { designStorms, INCH } from '../src/model/hydrology.ts'
import parameters from '../src/model/parameters.json' with { type: 'json' }
import { live, featured } from '../src/data.ts'
import { keys, type Key } from '../src/model/portfolios.ts'
import type { Suite } from '../src/model/summary.ts'
import type { Run } from '../src/model/simulate.ts'
import { dateName, Units, percent, count, signedMoney } from '../src/view/format.ts'

const suite = json<Suite>('results/suite.json')
const remote = process.argv.includes('--live')
const interim = process.argv.includes('--partial')
if (!interim) assert(suite.complete, 'A release sweep requires the complete replay set')
const root = 'test-results/sweep/' + (remote ? 'live' : 'local')
mkdirSync(root, { recursive: true })
const all = [...localSite().storms, ...designStorms()]
const list = suite.stormIds.filter((id) =>
  suite.models.some((r) => r.storm === id && r.plan !== 'base'),
)
assert.equal(list[0], featured)
const server = remote ? null : await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const url = server?.resolvedUrls?.local[0] ?? live
const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(120_000)
const messages: string[] = []
page.on('pageerror', (e) => messages.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') messages.push(m.text())
})
page.on('response', (res) => {
  if (res.status() >= 400) messages.push(res.url())
})
const u = new Units()
const seen: string[] = []
const changes: string[] = []
let prior: Key | undefined
try {
  const click = (s: string) => page.locator(s).click()
  const pick = (key: Key) => page.locator('[data-plan="' + key + '"][aria-pressed="true"]')
  const current = (id: string, plan: string) =>
    json<Run>('public/scenarios/hollis/' + plan + '-' + id + '.json')
  await page.goto(url + '?still=1' + (process.argv.includes('--flat') ? '&flat=1' : ''), {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForSelector('#app[data-ready]')
  await click('#tab-fix')
  for (const id of list) {
    const storm = all.find((s) => s.id === id)!
    const options = keys.filter((plan) => suite.models.some((m) => m.storm === id && m.plan === plan))
    if (id !== featured) {
      await click('#storm-button')
      await click('[data-storm="' + id + '"]')
      await page.waitForFunction(
        (expected) => document.querySelector('#storm-button b')?.textContent === expected,
        dateName(storm),
      )
    }
    assert.equal(await page.locator('#storm-button b').textContent(), dateName(storm))
    const same = prior && options.includes(prior) ? prior : undefined
    if (same) {
      await pick(same).waitFor()
      changes.push(id + '/' + same)
    } else await page.locator('#auto-design').waitFor()
    const before = current(id, 'base')
    const order = same ? [same, ...options.filter((k) => k !== same)] : options
    for (const key of order) {
      const after = current(id, key)
      if (key !== same) await click('[data-plan="' + key + '"]')
      await pick(key).waitFor()
      await page.waitForSelector('#comparison:visible')
      const pair = page.locator('.pair-summary')
      assert.equal(await pair.locator('h2').count(), 1)
      const saved = before.kpi.harmful - after.kpi.harmful
      assert.equal(
        await pair.locator('.headline-benefit strong').textContent(),
        before.kpi.harmful ? percent(Math.abs(saved) / before.kpi.harmful, 2) : '—',
      )
      const a0 = suite.models.find((m) => m.storm === id && m.plan === 'base')!.impact
      const b0 = suite.models.find((m) => m.storm === id && m.plan === key)!.impact
      const change = a0.damage.map((v, i) => {
        const total = v - b0.damage[i]
        const contact = a0.firstContact[i] - b0.firstContact[i]
        return { total, contact, other: total - contact }
      })
      assert.equal(
        await pair.locator('.pair strong').first().textContent(),
        signedMoney(change[1].total),
      )
      assert.equal(
        await pair.locator('.entry-alert').count(),
        Number(Math.abs(change[1].contact) > Math.abs(change[1].other)),
      )

      for (const metric of [false, true]) {
        if (u.metric !== metric) {
          await click('#units')
          u.metric = metric
        }
        const rows = await pair
          .locator('.compare-line:not(.compare-head)')
          .evaluateAll((lines) =>
            lines.map((el) => [...el.children].slice(1).map((x) => x.textContent)),
          )
        const values = (run: Run) => [
          u.d(Math.max(...run.series.map((r) => r.sensor[0])), 2),
          count(run.kpi.residential),
          count(run.kpi.basements),
          u.a(run.kpi.area),
          u.l(run.kpi.street),
        ]
        const a = values(before),
          b = values(after)
        assert.deepEqual(
          rows,
          a.map((v, i) => [v, b[i]]),
          id + ' ' + key + ' ' + u.height,
        )
        assert(await pair.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'Comparison overflow')
        assert(!/NaN|undefined|Infinity/.test(await pair.innerText()))
        await click('#impact-detail')
        const getRows = async (id: string) =>
          page
            .locator('#' + id + ' .compare-line:not(.compare-head)')
            .evaluateAll((rows) => rows.map((row) => [...row.children].map((x) => x.textContent)))
        assert.deepEqual(
          await getRows('peak-shifts'),
          b0.paired!.changes.map((c) => [
            u.d(c.inch * INCH, metric ? 2 : 1),
            count(c.down),
            count(c.up),
          ]),
        )
        assert.deepEqual(
          await getRows('loss-split'),
          change.map((c, i) => [
            u.d(parameters.impact.entry.value[i] * INCH, metric ? 2 : 0),
            signedMoney(c.contact),
            signedMoney(c.other),
          ]),
        )
        assert(
          await page.locator('#dialog-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          'Impact details overflow',
        )
        if (change[1].total && Math.abs(change[1].contact) > Math.abs(change[1].other) && !metric) {
          await page.locator('#loss-split').scrollIntoViewIfNeeded()
          await page.screenshot({ path: root + '/' + id + '-' + key + '-sensitivity.png' })
        }
        await page.keyboard.press('Escape')
        await page.locator('#dialog').waitFor({ state: 'hidden' })
      }
      seen.push(id + '/' + key)
      prior = key
      assert.deepEqual(messages, [])
    }
    console.log(id, order.join(', '), 'OK')
  }
  assert.equal(seen.length, suite.models.filter((r) => r.plan !== 'base').length)
  assert.equal(new Set(seen).size, seen.length)
  await click('#end-pair')
  await page.waitForSelector('#auto-design')
  assert.deepEqual(messages, [])
  writeFileSync(
    root + '/results.json',
    JSON.stringify({ url, seen, changes, messages }, null, 2) + '\n',
  )
  console.log(
    'Both unit systems checked across',
    seen.length,
    'comparisons and',
    changes.length,
    'retained plan selections',
  )
} catch (e) {
  await page.screenshot({ path: root + '/error.png' }).catch(() => {})
  if (messages.length) console.error(messages)
  throw e
} finally {
  await browser.close()
  await server?.close()
}
