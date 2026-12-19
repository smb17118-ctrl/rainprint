import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launch } from '../scripts/browser.ts'
import { preview } from 'vite'

const outDir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'dist'
const root = 'test-results/tour/'
mkdirSync(root, { recursive: true })
const server = await preview({
  build: { outDir },
  preview: { port: 0, host: '127.0.0.1', open: false },
})
const browser = await launch()
const complete = !process.argv.includes('--preview')
try {
  for (const [width, height, flat] of [
    [1440, 900, false],
    [390, 844, false],
    [1030, 745, true],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.setDefaultTimeout(60000)
    const loc = (s: string) => page.locator(s).first()
    const click = (s: string) => loc(s).click()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    await page.goto(server.resolvedUrls!.local[0] + '?still=1' + (flat ? '&flat=1' : ''))
    await page.waitForSelector('#app[data-ready]')
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1200)
    try {
      for (let i = 0; i <= 5; i++) {
        await click(i === 0 ? '#tour' : '#next')
        await page.waitForSelector('#app[data-stage="' + i + '"]')
        assert.equal(await loc('#tour-pause').getAttribute('aria-label'), 'Pause tour')
        if (i > 0)
          assert(
            await loc('#next').evaluate((e) => document.activeElement === e),
            'Focus on the chapter controls was lost',
          )
        if (i === 2 && complete) {
          await page.waitForSelector('#origins:visible')
          await page.waitForSelector('.ranked')
        }
        if (i === 3) await page.waitForSelector('#comparison:visible')
        if (i === 4) await page.waitForSelector('.study .graph')
        if (i === 5) await page.waitForSelector('#tour-drawing svg')
        await page.waitForTimeout(flat ? 620 : 350)
        await page.screenshot({ path: root + width + '-' + i + '.png' })
        const dim = await loc('#tour-card').boundingBox()
        assert(dim && dim.x > 0 && dim.y > 0 && dim.y + dim.height <= height)
        if (i === 5) {
          const drawing = await loc('#tour-drawing svg').boundingBox()
          assert(
            drawing && drawing.y + drawing.height <= dim.y - 8,
            'The tour card must clear the drawing',
          )
        }
        assert.equal(errors.length, 0, errors.join('\n'))
      }
      await click('#tour-export')
      await page.waitForSelector('#print-report:enabled')
      await click('#close')
      assert(await loc('#tour-card').isHidden())
      await click('#tour')
      await click('#next')
      await click('#prev')
      await page.keyboard.press('Escape')
      assert(await loc('#tour-card').isHidden())
      assert.equal(errors.length, 0, errors.join('\n'))
      console.log(width, 'All chapters and export passed')
    } catch (error) {
      await page.screenshot({ path: root + width + '-failure.png' })
      console.error(
        errors,
        await loc('#tour-card')
          .innerText()
          .catch(() => ''),
      )
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
}
