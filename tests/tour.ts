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
const sizes: [number, number, boolean][] = process.argv.includes('--compact')
  ? [
      [844, 390, false],
      [667, 375, false],
      [568, 320, true],
      [320, 568, false],
      [375, 667, false],
    ]
  : [
      [1440, 900, false],
      [390, 844, false],
      [1030, 745, true],
    ]
try {
  for (const [width, height, flat] of sizes) {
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
      // A primary action below the fold or behind a floating legend looks
      // usable in a DOM check. Test the actual hit targets after layout.
      const problems = await page.evaluate(() => {
        const failures: string[] = []
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect()
        for (const s of [
          '#units',
          '#tour',
          '#start-trace',
          '#tab-fix',
          '#tab-prove',
          '#play',
          '#evidence',
          '#switch-sensor',
        ]) {
          const r = box(s)
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          if (!hit?.closest(s) || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth)
            failures.push(s)
        }
        const flag = box('.selected .flag')
        for (const s of [
          '#weather',
          '#legend',
          '#playback',
          '#panel',
          '.map-tools',
          'header',
          'footer',
        ]) {
          const r = box(s)
          if (
            Math.min(r.bottom, flag.bottom) > Math.max(r.y, flag.y) &&
            Math.min(r.right, flag.right) > Math.max(r.x, flag.x)
          )
            failures.push('sensor under ' + s)
        }
        if (document.documentElement.scrollWidth > innerWidth) failures.push('horizontal overflow')
        return failures
      })
      await page.screenshot({ path: root + width + '-opening.png' })
      assert.deepEqual(problems, [])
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
        assert(
          dim && dim.x > 0 && dim.y > 0 && dim.x + dim.width <= width && dim.y + dim.height <= height,
        )
        if (i === 1 || i === 4) {
          const flag = await loc('.selected .flag').boundingBox()
          assert(
            flag && flag.y >= 0 && flag.y + flag.height <= dim.y,
            'Keep sensor clear of chapter text',
          )
        }
        if (i === 3) {
          const handle = await loc('#split-handle').boundingBox()
          const totals = await loc('#compare-readout').boundingBox()
          assert(
            handle && totals && handle.y >= totals.y + totals.height,
            'Handle clears peak comparison',
          )
          assert(handle.y + handle.height <= dim.y, 'Handle clears tour text')
        }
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
