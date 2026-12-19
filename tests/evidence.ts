import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { mainIds } from '../src/model/protocol.ts'
import { featured } from '../src/data.ts'
const outDir = process.argv[2] ?? 'dist'
const root = 'test-results/evidence/'
mkdirSync(root, { recursive: true })
const server = await preview({
  build: { outDir },
  preview: { port: 0, host: '127.0.0.1', open: false },
})
const browser = await launch()
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(String(r.status()) + ' ' + r.url())
    })
    await page.goto(server.resolvedUrls!.local[0] + '?still=1')
    await page.waitForSelector('#app[data-ready]')
    await page.evaluate(() => document.fonts.ready)
    const mark = async (id: string) => {
      await page.waitForTimeout(180)
      await page.screenshot({ path: root + width + '-' + id + '.png' })
      for (const selector of ['#detail', 'dialog[open] #dialog-body']) {
        if (await page.locator(selector).count()) {
          const overflow = await page
            .locator(selector)
            .evaluate((el) => el.scrollWidth - el.clientWidth)
          assert(overflow <= 1, id + ' ' + selector + ' overflow ' + overflow)
        }
      }
      assert(!errors.length, errors.join('; '))
    }
    await mark('trace')
    await page.locator('#evidence').click()
    await page.waitForSelector('[data-score="withheld"][aria-pressed=true]')
    await mark('withheld')
    const all = page.locator('[data-evidence="folds"]')
    assert.match(await all.innerText(), /\d+\/\d+ peaks within ±\d+%/)
    assert(
      await all.evaluate((el) => {
        const parent = el.closest('#detail')!.getBoundingClientRect()
        const { top, bottom } = el.getBoundingClientRect()
        return top >= parent.top && bottom <= parent.bottom && bottom <= window.innerHeight
      }),
      'The storm comparison must be visible before scrolling',
    )
    assert((await page.locator('.peaks').innerText()).includes('46.14'))
    await page.locator('[data-score="calibrated"]').click()
    await page.waitForSelector('[data-score="calibrated"][aria-pressed=true]')
    await mark('calibration')
    await page.locator('[data-evidence="folds"]').click()
    assert.equal(await page.locator('#typical-peak').count(), 0)
    await page.locator('#close').click()
    await page.locator('[data-score="withheld"]').click()
    for (const name of ['rain', 'folds', 'method']) {
      await page.locator('[data-evidence="' + name + '"]').click()
      await mark(name)
      if (name === 'rain') assert.equal(await page.locator('dialog tbody tr').count(), 4)
      if (name === 'folds') {
        assert.equal(await page.locator('dialog [data-storm]').count(), mainIds.length)
        assert.equal(await page.locator('dialog [data-profile]').count(), mainIds.length * 4)
        assert.match(await page.locator('#within-fit').innerText(), /On \d+ of \d+ profiles/)
        const reference = page.locator('#typical-peak')
        await reference.scrollIntoViewIfNeeded()
        assert.match(await reference.innerText(), /came closer on \d+ of \d+ profiles/)
        await mark('typical')
        const pick = page.locator('dialog [data-profile="2026-11-12"][data-station="2"]')
        assert((await pick.getAttribute('aria-label'))?.includes('Excluded'))
        await pick.click()
        await page.waitForSelector('#detail [data-storm="2026-11-12"][aria-pressed=true]', {
          state: 'attached',
        })
        assert((await page.locator('#detail').innerText()).includes('Missing readings'))
        await page.locator('#switch-sensor').click()
        await page.locator('dialog [data-site="0"]').click()
        await page.locator('#detail [data-storm="' + featured + '"]').click()
        await page.waitForSelector('#detail [data-storm="' + featured + '"][aria-pressed=true]', {
          state: 'attached',
        })
        continue
      }
      await page.locator('#close').click()
    }
    for (const date of [...mainIds, featured]) {
      await page.locator('#detail [data-storm="' + date + '"]').click()
      await page.waitForSelector('#detail [data-storm="' + date + '"][aria-pressed=true]', {
        state: 'attached',
      })
      if (date === '2026-11-12') {
        await page.locator('#switch-sensor').click()
        await page.locator('dialog [data-site="2"]').click()
        assert((await page.locator('#detail').innerText()).includes('Missing readings'))
        await mark('missing')
        await page.locator('#switch-sensor').click()
        await page.locator('dialog [data-site="0"]').click()
      }
      console.log(width, date, (await page.locator('.peaks strong').allTextContents()).join(' / '))
    }
    await page.locator('#scorecard').click()
    await mark('gates')
    await page.locator('#close').click()
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
