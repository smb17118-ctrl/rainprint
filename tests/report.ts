import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'

const root = 'test-results/report/'
const outDir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'dist'
const short = process.argv.includes('--quick')
const single = process.argv.includes('--single')
const target = process.argv.find((s) => s.startsWith('--plan='))?.split('=')[1] ?? 'showcase'
mkdirSync(root, { recursive: true })
const server = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const browser = await launch()
const errors: string[] = []
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    })
    page.setDefaultTimeout(100000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const el = (s: string) => page.locator(s).first()
    const click = (s: string) => el(s).click()
    const frame = page.frameLocator('#print-page')
    const snap = async (name: string) => {
      await page.waitForTimeout(450)
      await page.screenshot({ path: root + width + '-' + name + '.png' })
      assert(await el('#dialog').evaluate((n) => n.clientWidth + 1 >= n.scrollWidth), 'outside dialog')
      assert(
        await frame.locator('body').evaluate((doc) => doc.scrollWidth <= doc.clientWidth + 2),
        'paper too wide',
      )
      assert.equal(errors.length, 0, errors.join('\n'))
    }
    try {
      await page.goto(server.resolvedUrls!.local[0] + '?still=1')
      await page.waitForSelector('#app[data-ready]')
      await click('#tab-fix')
      await click('[data-plan="' + target + '"]')
      await page.waitForSelector('#comparison:visible')
      if (outDir === 'dist') {
        const colors = await page.locator('.pair-summary .compare-line').evaluateAll((rows) =>
          rows.map((row) => {
            const after = row.querySelector('strong')
            return (
              !after ||
              after.previousElementSibling?.textContent !== after.textContent ||
              !after.className
            )
          }),
        )
        assert(colors.length > 0 && colors.every(Boolean), 'Equal displayed values must be neutral')
        await page.screenshot({ path: root + width + '-pair.png' })
        await click('#impact-detail')
        await page.getByRole('heading', { name: 'Which buildings changed?' }).waitFor()
        const panel = el('#dialog-body')
        assert((await panel.innerText()).includes('Newly reached'))
        assert(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1), 'paired table overflow')
        await page.screenshot({ path: root + width + '-crossings.png' })
        for (const section of ['peak-shifts', 'loss-split']) {
          const item = el('#' + section)
          assert.equal(await item.locator('.compare-line:not(.compare-head)').count(), 3)
          await item.scrollIntoViewIfNeeded()
          await page.screenshot({ path: root + width + '-' + section + '.png' })
        }
        await click('#close')
      }
      await click('#open-report')
      await page.waitForSelector('#print-report:enabled')
      await frame.locator('.sheet').first().waitFor()
      await snap('summary')
      if (outDir === 'dist')
        assert((await frame.locator('.sheet').first().innerText()).includes('newly reached it'))
      await click('#go-plan')
      await snap('sheet')
      if (width < 760) {
        await click('#report-zoom')
        assert(await frame.locator('body').evaluate((n) => n.scrollWidth > n.clientWidth))
        await click('#report-zoom')
        await snap('fit')
      }
      await click('#go-top')
      if (width === 1440) {
        let id = ''
        for (const type of ['html', 'svg', 'geojson', 'csv', 'sites', 'runs', 'dxf']) {
          const started = page.waitForEvent('download')
          await click('[data-save=' + type + ']')
          const file = await started
          const stem = file.suggestedFilename().split('.')[0]
          if (!id) id = stem
          assert.equal(id, stem)
          const ext = type === 'sites' || type === 'runs' ? type + '.csv' : type
          assert.equal(file.suggestedFilename(), id + '.' + ext)
          await file.saveAs(root + 'plan.' + ext)
          const raw = readFileSync(root + 'plan.' + ext, 'utf8')
          assert(raw.includes(id.split('-').slice(0, 2).join('-')))
          if (type === 'geojson') {
            const cells: { properties: { block: number } }[] = JSON.parse(raw).features
            assert(cells.length)
            const blocks = new Set(cells.map((c) => c.properties.block)).size
            const title = [
              cells.length.toLocaleString('en-US'),
              cells.length === 1 ? 'cell' : 'cells',
              '/',
              blocks.toLocaleString('en-US'),
              blocks === 1 ? 'block' : 'blocks',
            ].join(' ')
            for (const kind of ['html', 'svg']) {
              const file = readFileSync(root + 'plan.' + kind, 'utf8').replace(/\s+/g, ' ')
              assert(file.includes('>' + title + '<'), title + ' missing from ' + kind)
            }
          }
          if (type === 'sites') assert(raw.includes('reference_cell,crs,easting_m,northing_m'))
          if (type === 'runs') {
            const table = raw.trim().split('\r\n')
            assert(table[0].includes('window_start_utc,window_end_utc'))
            assert.equal(
              table.length - 1,
              await frame.locator('.p4 table').first().locator('tbody tr').count(),
            )
          }
        }
        const pdf = await browser.newPage({ viewport: { width: 850, height: 1170 } })
        await pdf.setContent(readFileSync(root + 'plan.html', 'utf8'))
        await pdf.emulateMedia({ media: 'print' })
        await pdf.evaluate(() => document.fonts.ready)
        const space = await pdf.locator('.sheet').evaluateAll((pages) =>
          pages.map((n) => ({
            bottom: Math.round(
              n.querySelector('footer')!.getBoundingClientRect().top -
                n.querySelector('.paper-body')!.getBoundingClientRect().bottom,
            ),
            side: n.scrollWidth - n.clientWidth,
            table: Array.from(n.querySelectorAll('table')).reduce(
              (m, t) => Math.max(m, t.clientWidth - n.querySelector('.paper-body')!.clientWidth),
              0,
            ),
          })),
        )
        console.log(target, id, 'white space', space)
        await pdf.pdf({
          path: root + 'plan.pdf',
          format: 'A4',
          preferCSSPageSize: true,
          printBackground: true,
          displayHeaderFooter: false,
        })
        if (!short) {
          for (let i = 0; i < space.length; i++)
            await pdf
              .locator('.sheet')
              .nth(i)
              .screenshot({ path: root + 'page-' + (i + 1) + '.png' })
        }
        assert.equal(space.length, 5)
        writeFileSync(root + 'layout.json', JSON.stringify({ id, width, space }, null, 2) + '\n')
        assert(
          space.every((n) => n.bottom >= 4 && n.side < 1 && n.table <= 1),
          JSON.stringify(space),
        )
        await pdf.close()
      }
      await click('#close')
      await click('#tab-prove')
      await click('#open-exports')
      await page.waitForSelector('#print-report:enabled')
      await click('#close')
      await click('#scorecard')
      assert(!(await el('#dialog').evaluate((n) => n.classList.contains('paper-preview'))))
      assert.equal(errors.length, 0, errors.join('\n'))
      console.log(width, 'Report OK')
    } catch (e) {
      await page.screenshot({ path: root + width + '-failure.png' })
      console.error(
        errors,
        await el('dialog')
          .innerText()
          .catch(() => 'No dialog'),
      )
      throw e
    } finally {
      await page.close()
    }
    if (single) break
  }
} finally {
  await browser.close()
  await server.close()
}
