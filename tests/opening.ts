import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launch } from '../scripts/browser.ts'
import { localServer } from '../scripts/preview.ts'

const out = 'test-results/opening/'
mkdirSync(out, { recursive: true })
const site = await localServer()
const browser = await launch()
try {
  for (const [width, height, cancel] of [
    [1440, 900, false],
    [390, 844, true],
    [360, 640, false],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(45000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    let resume!: () => void
    const hold = new Promise<void>((resolve) => {
      resume = resolve
    })
    let requests = 0
    await page.route('**/grid.gz', async (route) => {
      requests++
      await hold
      await route.continue()
    })
    try {
      await page.goto(site.url + (cancel ? '?show=tour' : ''), { waitUntil: 'domcontentloaded' })
      const first = page.locator('#opening-view .peaks')
      await first.waitFor()
      assert.match((await first.textContent()) ?? '', /46\.14/)
      assert.equal(await page.locator('#app').getAttribute('data-ready'), null)
      for (const id of ['play', 'tab-trace', 'evidence', 'info'])
        assert(!(await page.locator('#' + id).isVisible()), id)
      assert(await page.locator('#units').isVisible())
      const tour = page.locator('#tour')
      assert.equal(await tour.getAttribute('aria-pressed'), String(cancel))
      await page.screenshot({ path: out + width + '-early.png' })
      await page.locator('#units').click()
      const metric = await first.innerText()
      assert(metric.includes('cm'))
      await tour.focus()
      await page.keyboard.press('Enter')
      assert.equal(await tour.getAttribute('aria-pressed'), String(!cancel))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      await page.screenshot({ path: out + width + '-metric.png' })
      resume()
      await page.waitForSelector('#app[data-ready]')
      assert.equal(await page.locator('#opening-view').count(), 0)
      assert.equal(await tour.getAttribute('aria-pressed'), String(!cancel))
      if (!cancel) await page.locator('#skip').click()
      assert.equal(await page.locator('#detail .peaks').innerText(), metric)
      assert.equal(requests, 1)
      assert.deepEqual(errors, [])
      console.log(
        width,
        'Reading, unit preference and tour',
        cancel ? 'cancellation' : 'request',
        'retained',
      )
    } finally {
      resume()
      await page.close()
    }
  }
} finally {
  await browser.close()
  await site.close()
}
