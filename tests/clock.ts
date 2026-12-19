import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { localSite } from '../scripts/local-site.ts'
import { eventWindow } from '../src/model/event-time.ts'
import { dateName } from '../src/view/format.ts'

const windows = localSite().storms.map((s) => ({ s, w: eventWindow(s)! }))
const shifted = windows.find((p) => p.w.shifted)!
const root = 'test-results/clock/'
mkdirSync(root, { recursive: true })
const server = await preview({
  build: { outDir: 'dist' },
  preview: { port: 0, host: '127.0.0.1', open: false },
})
const browser = await launch()
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    // Test from a browser in a different time zone from the study.
    const page = await browser.newPage({
      viewport: { width, height },
      timezoneId: 'Asia/Seoul',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(90000)
    const faults: string[] = []
    page.on('pageerror', (e) => faults.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') faults.push(m.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) faults.push(r.url())
    })
    const el = (q: string) => page.locator(q).first()
    const click = (q: string) => el(q).click()
    await page.goto(server.resolvedUrls!.local[0] + '?still=1&flat=1')
    await el('#app[data-ready]').waitFor()
    await click('#tab-fix')
    await click('#storm-button')
    await page.evaluate(() => document.fonts.ready)
    for (const { s, w } of windows) {
      const option = el('dialog [data-storm="' + w.key + '"]')
      const label = (await option.textContent())!
      for (const text of [dateName(s), w.clock, 'UTC key ' + s.id]) assert(label.includes(text), text)
      assert(
        await option.evaluate(
          (e) =>
            e.scrollWidth <= e.clientWidth + 1 &&
            e.querySelector('small')!.getBoundingClientRect().right <
              e.querySelector('span')!.getBoundingClientRect().left,
        ),
      )
    }
    const chosen = el('dialog [data-storm="' + shifted.s.id + '"]')
    await chosen.scrollIntoViewIfNeeded()
    await page.screenshot({ path: root + width + '-storms.png' })
    await chosen.click()
    await page.waitForFunction(
      (label) => document.querySelector('#storm-button b')?.textContent === label,
      dateName(shifted.s),
    )
    await click('[data-plan="showcase"]')
    await el('#comparison:visible').waitFor()
    await click('#open-report')
    await el('#print-report:enabled').waitFor()
    const frame = page.frameLocator('#print-page')
    const first = await frame.locator('.p1 .paper-body').innerText()
    for (const term of [dateName(shifted.s), shifted.w.date, shifted.w.clock, shifted.s.id])
      assert(first.toLowerCase().includes(term.toLowerCase()), term)
    const table = await frame.locator('.p4 table').first().innerText()
    assert(table.includes('UTC ' + shifted.s.id))
    const toolbar = el('#filebar')
    const outside = await toolbar.evaluate((e) =>
      [...e.querySelectorAll('button')].some(
        (btn) =>
          btn.getBoundingClientRect().right > e.getBoundingClientRect().right ||
          btn.scrollWidth > btn.clientWidth + 1,
      ),
    )
    assert(!outside, 'Export buttons fit ' + width)
    const [run] = await Promise.all([page.waitForEvent('download'), click('[data-save=runs]')])
    assert(run.suggestedFilename().endsWith('-' + shifted.s.id + '.runs.csv'))
    await run.saveAs(root + width + '-results.csv')
    await page.screenshot({ path: root + width + '-tools.png' })
    const [file] = await Promise.all([page.waitForEvent('download'), click('[data-save=html]')])
    assert(file.suggestedFilename().endsWith('-' + shifted.s.id + '.html'))
    const path = root + width + '-' + file.suggestedFilename()
    await file.saveAs(path)
    const pdf = await browser.newPage({
      viewport: { width: 850, height: 1170 },
      timezoneId: 'Asia/Seoul',
    })
    const { pathToFileURL } = await import('node:url')
    await pdf.goto(pathToFileURL(path).toString())
    await pdf.emulateMedia({ media: 'print' })
    await pdf.evaluate(() => document.fonts.ready)
    const margins = await pdf
      .locator('.sheet')
      .evaluateAll((nodes) =>
        nodes.map((n) =>
          Math.floor(
            n.querySelector('footer')!.getBoundingClientRect().top -
              n.querySelector('.paper-body')!.getBoundingClientRect().bottom,
          ),
        ),
      )
    assert(margins.length > 0 && margins.every((n) => n >= 0), margins.join(','))
    if (width === 1440)
      for (const k of [1, 4])
        await pdf.locator('.p' + k).screenshot({ path: root + 'page-' + k + '.png' })
    await pdf.close()
    assert.deepEqual(faults, [])
    console.log(
      width,
      'New York times and UTC keys matched in a Seoul browser, file and report',
      margins,
    )
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
