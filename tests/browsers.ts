import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, firefox, webkit, type Browser } from 'playwright'
import assert from 'node:assert/strict'
import { launch } from '../scripts/browser.ts'
import { localServer } from '../scripts/preview.ts'

const phase = process.argv.find((s) => s.startsWith('--phase='))?.split('=')[1] ?? 'local'
if (!/^[a-z0-9_-]+$/i.test(phase)) throw new Error('Bad output suffix')
const destination = 'test-results/browsers/' + phase + '/'
mkdirSync(destination, { recursive: true })
const site = await localServer()
const reports: unknown[] = []
const failures: string[] = []
const engines: [string, () => Promise<Browser>][] = [
  ['chromium', () => launch(chromium)],
  ['firefox', () => launch(firefox)],
  ['webkit', () => launch(webkit)],
]
if (process.argv.includes('--installed')) {
  for (const channel of ['chrome', 'msedge'])
    engines.push([channel, () => chromium.launch({ channel, headless: true })])
}
try {
  for (const [name, open] of engines) {
    if (process.env.RAINPRINT_BROWSER && name !== process.env.RAINPRINT_BROWSER) continue
    let browser: Browser | undefined
    try {
      browser = await open()
      const version = browser.version()
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ]) {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
        page.setDefaultTimeout(20000)
        const id = name + '-' + width
        const errors: string[] = []
        page.on('pageerror', (e) => errors.push(String(e)))
        page.on('console', (e) => {
          if (e.type() === 'error') errors.push(e.text())
        })
        page.on('response', (r) => {
          if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
        })
        page.on('request', (r) => {
          if (
            !r.url().startsWith(site.url) &&
            !r.url().startsWith('blob:') &&
            !r.url().startsWith('data:')
          )
            errors.push('Unexpected external request')
        })
        try {
          const started = performance.now()
          await page.goto(site.url, { waitUntil: 'domcontentloaded' })
          await page.waitForSelector('#app[data-ready]')
          const ms = Math.round(performance.now() - started)
          const mode = await page.locator('#app').getAttribute('data-mode')
          const timing = await page.evaluate(() => ({
            marks: Object.fromEntries(
              performance.getEntriesByType('mark').map((e) => [e.name, Math.round(e.startTime)]),
            ),
            assets: performance.getEntriesByType('resource').map((v) => {
              const r = v as PerformanceResourceTiming
              return [new URL(r.name).pathname.split('/').at(-1), Math.round(r.responseEnd)]
            }),
          }))
          await page.evaluate(() => document.fonts.ready)
          await page.screenshot({ path: destination + id + '.png' })
          const scrub = page.locator('#scrub')
          const initial = await scrub.inputValue()
          await page.waitForTimeout(300)
          assert.equal(initial, await scrub.inputValue(), 'Reduced motion must start paused')
          assert((await page.locator('.peaks').first().innerText()).includes('46.14'))
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
            0,
          )
          await page.locator('#tab-trace').focus()
          await page.keyboard.press('ArrowRight')
          assert.equal(await page.locator('#tab-fix').getAttribute('aria-selected'), 'true')
          await page.keyboard.press('ArrowRight')
          assert.equal(await page.locator('#tab-prove').getAttribute('aria-selected'), 'true')
          if (width < 760) await page.locator('#drawer').click()
          await page.locator('#scorecard').click()
          assert((await page.locator('dialog').innerText()).includes('G1'))
          await page.keyboard.press('Escape')
          await page.locator('#tab-trace').click()
          await page.locator('#units').click()
          assert((await page.locator('.peaks').innerText()).includes('cm'))
          await page.locator('#tour').click()
          await page.locator('#skip').click()
          assert.equal(await page.locator('#tour').getAttribute('aria-pressed'), 'false')
          assert.deepEqual(errors, [])
          reports.push({ id, width, height, version, mode, ms, errors, timing })
          console.log(id, mode, version, ms + ' ms')
        } catch (error) {
          failures.push(id + ' ' + String(error).slice(0, 500) + ' ' + errors.join(', ').slice(0, 500))
          console.error(failures.at(-1))
          if (!page.isClosed())
            await page
              .screenshot({ path: destination + id + '-failure.png', timeout: 5000 })
              .catch(() => {})
        } finally {
          await page.close()
        }
      }
    } catch (error) {
      failures.push(name + ' ' + String(error).slice(0, 500))
      console.error(failures.at(-1))
    } finally {
      await browser?.close()
    }
  }
} finally {
  await site.close()
  writeFileSync(destination + 'report.json', JSON.stringify({ reports, failures }, null, 2) + '\n')
}
assert.equal(failures.length, 0)
assert(reports.length)
