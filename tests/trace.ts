import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'

const root = 'test-results/trace/'
const outDir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'dist'
const recompute = process.argv.includes('--live')
mkdirSync(root, { recursive: true })
const server = await preview({
  build: { outDir },
  preview: { port: 0, host: '127.0.0.1', open: false },
})
const browser = await launch()
try {
  for (const [width, height, flat] of [
    [1440, 900, false],
    [390, 844, false],
    [1060, 780, true],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(85000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const click = (s: string) => page.locator(s).first().click()
    const screenshot = async (name: string) => {
      await page.waitForTimeout(flat ? 400 : 300)
      await page.screenshot({ path: root + width + '-' + name + '.png' })
      for (const s of ['#detail', 'dialog[open] #dialog-body']) {
        const e = page.locator(s)
        if (await e.count())
          assert(
            await e.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
            name + ' overflow ' + s,
          )
      }
      assert.equal(errors.length, 0, errors.join('\n'))
    }
    await page.goto(server.resolvedUrls!.local[0] + '?still=1' + (flat ? '&flat=1' : ''))
    await page.waitForSelector('#app[data-ready]')
    await page.evaluate(() => document.fonts.ready)
    await screenshot('start')
    await click('#start-trace')
    await page.waitForSelector('#origins:visible')
    await page.waitForSelector('[data-lens=point][aria-pressed=true]')
    await screenshot('spot')
    if (outDir === 'dist')
      assert.match(
        await page.locator('.trace-result .note').first().innerText(),
        /^All [\d,]+ tags within/,
      )
    assert.equal(await page.locator('.mix-keys strong').count(), 3)
    const labels = await page.locator('.mix-keys strong').allInnerTexts()
    assert(Math.abs(labels.reduce((s, m) => s + parseFloat(m), 0) - 100) < 0.2)
    console.log(
      width,
      labels.join(' / '),
      await page.locator('.trace-result .note').first().textContent(),
    )
    if (width < 760) await click('#drawer')
    await click('#source-table')
    assert((await page.locator('dialog [data-block]').count()) > 0)
    const check = page.locator('#sample-check')
    assert.equal(await check.locator('tbody tr').count(), 3)
    assert((await check.innerText()).includes('percentage points'))
    assert(
      await check
        .locator('thead')
        .evaluate(
          (n) => n.getBoundingClientRect().height > 10 && getComputedStyle(n).clipPath === 'none',
        ),
      'The sample and full count must be labelled',
    )
    assert(await check.locator('.table-scroll').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
    assert(await check.evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
    await screenshot('sources')
    await click('dialog [data-block]')
    await page.waitForSelector('#map-hint:visible')
    await click('[data-lens=blocks]')
    await page.waitForSelector('.curve')
    assert(await page.locator('.big-finding').isVisible())
    await screenshot('blocks')
    await click('[data-lens=flow]')
    await page.waitForSelector('.fates')
    await screenshot('fates')
    await click('#source-table')
    assert.equal(await page.locator('dialog tbody tr').count(), 3)
    await screenshot('ledger')
    await click('#close')
    await click('[data-lens=point]')
    await click('#units')
    await screenshot('metric')
    await click('#how-trace')
    await screenshot('help')
    await click('#close')
    await click('#leave-trace')
    await page.waitForSelector('#origins[hidden]', { state: 'attached' })
    await page.locator('#scene').press('Enter')
    await page.waitForSelector('.trace-result')
    assert(
      (await page.locator('.trace-result .overline').innerText())
        .toLowerCase()
        .includes('map selection'),
    )
    await page.locator('#scrub').press('ArrowRight')
    await screenshot('center')
    if (outDir === 'dist')
      assert.match(await page.locator('.trace-result .note').first().innerText(), /sampled tags/)
    if (outDir === 'dist' && (await page.locator('#source-table').count())) {
      assert(await page.locator('#sample-note').isVisible())
      await click('#source-table')
      assert.match(await check.innerText(), /of the sample in this circle/)
      assert.equal(await check.locator('table').count(), 0)
      await screenshot('margin')
      await click('#close')
    }
    if (width === 1440 && recompute) {
      await click('#live-trace')
      await page.waitForSelector('#trace-status:not(:empty)')
      await page.getByRole('button', { name: 'Restore reference tags' }).waitFor({ timeout: 600000 })
      await page.waitForSelector('#trace-status:empty', { state: 'attached' })
      assert((await page.locator('#detail').innerText()).includes('Independent 32 m run'))
      await screenshot('worker')
      await click('#live-trace')
      await page.getByRole('button', { name: 'Recalculate in browser' }).waitFor()
      assert(!(await page.locator('#detail').innerText()).includes('Independent 32 m run'))
    }
    await click('#tab-prove')
    assert(await page.locator('#origins').isHidden())
    assert(
      (await page.locator('#sensors').isVisible()) ||
        !(await page.locator('#sensors').getAttribute('hidden')),
    )
    await page.close()
    assert.equal(errors.length, 0, errors.join('\n'))
  }
} finally {
  await browser.close()
  await server.close()
}
