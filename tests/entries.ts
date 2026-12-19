/** Open the links a reader can follow directly from the write-up. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { live, featured } from '../src/data.ts'
import { json } from '../scripts/local-site.ts'
import type { Suite } from '../src/model/summary.ts'
import { percent } from '../src/view/format.ts'

const remote = process.argv.includes('--live')
const server = remote
  ? undefined
  : await preview({ build: { outDir: 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false } })
const base = remote ? live : server!.resolvedUrls!.local[0]
const dir = 'test-results/' + (remote ? 'live-' : '') + 'links/'
mkdirSync(dir, { recursive: true })
const browser = await launch()
const suite = json<Suite>('results/suite.json')
const get = (key: string) =>
  suite.models.find((r) => r.storm === featured && r.plan === key)!.kpi.harmful
const improvement = percent(Math.abs(1 - get('showcase') / get('base')), 2)
try {
  for (const [width, height, flat] of [
    [1440, 900, false],
    [390, 844, false],
    [1030, 745, true],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.setDefaultTimeout(90000)
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    const el = (s: string) => page.locator(s).first()
    const open = async (target: string, selector: string) => {
      await page.goto(base + '?show=' + target + (flat ? '&flat=1' : ''), {
        waitUntil: 'domcontentloaded',
      })
      await page.waitForSelector('#app[data-ready]')
      await page.waitForSelector(selector)
      assert.deepEqual(errors, [])
    }
    const shot = async (name: string) => {
      await page.waitForTimeout(flat ? 425 : 240)
      await page.screenshot({ path: dir + width + '-' + name + '.png' })
      assert(await el('#detail').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
      assert.deepEqual(errors, [])
    }
    try {
      await open('tour', '#app[data-stage="0"]')
      const toggle = el('#tour-pause')
      await toggle.click()
      assert.equal(await toggle.getAttribute('aria-label'), 'Resume tour')
      const value = () => el('#tour-card progress').evaluate((n) => (n as HTMLProgressElement).value)
      const frozen = await value()
      await page.waitForTimeout(670)
      assert.equal(await value(), frozen)
      await el('#next').focus()
      for (let i = 1; i <= 3; i++) {
        await page.keyboard.press('Enter')
        await page.waitForSelector('#app[data-stage="' + i + '"]')
        assert(await el('#next').evaluate((n) => n === document.activeElement))
        assert.equal(await toggle.innerText(), 'Resume')
        if (i === 2) await page.waitForSelector('.ranked')
        if (i === 3) await page.waitForSelector('#comparison:visible')
        if (i > 1) await shot('paused-' + i)
      }
      assert((await el('#tour-card').innerText()).includes(improvement))
      await toggle.click()
      await page.waitForFunction(
        (t) => (document.querySelector('#tour-card progress') as HTMLProgressElement).value > t,
        await value(),
      )
      await page.keyboard.press('Escape')
      assert(await el('#tour-card').isHidden())
      assert(await el('#tour').evaluate((n) => n === document.activeElement))
      await open('trace', '.ranked')
      assert(await el('#origins').isVisible())
      await shot('trace')
      await open('plan', '#comparison:visible')
      assert((await el('.pair-summary').innerText()).includes(improvement))
      await shot('plan')
      await open('compare', 'dialog[open] .budget-choice')
      assert.match(await el('.budget-choice').innerText(), /FloodNet measured 46\.14 in/)
      assert(await el('.margin-check').isVisible())
      await shot('compare')
      await page.keyboard.press('Escape')
      assert(await el('#dialog').isHidden())
      assert(await el('#comparison').isVisible())
      await open('prove', '#tab-prove[aria-selected="true"]')
      await shot('prove')
      await open('report', '#print-report:enabled')
      await shot('report')
      await el('#close').click()
      assert(await el('#dialog').isHidden())
      assert.deepEqual(errors, [])
      console.log(width, flat ? 'flat' : 'WebGL', 'All links, pause, focus and resume passed')
    } catch (e) {
      console.error(errors)
      await page.screenshot({ path: dir + width + '-failure.png' })
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
