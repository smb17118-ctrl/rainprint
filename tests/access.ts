/** Focus, touch definitions and text contrast. A DOM check cannot measure
 * a translucent caption over every camera position. Review captures as well. */
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'

const outDir = process.argv[2] ?? 'dist'
const dest = 'test-results/access/'
mkdirSync(dest, { recursive: true })
const server = await preview({ build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await launch()
const report: { name: string; checked: number; min: number; problems: string[] }[] = []
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const mobile = width < 760
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'reduce',
      hasTouch: mobile,
    })
    page.setDefaultTimeout(60000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.goto(server.resolvedUrls!.local[0] + '?still=1')
    await page.waitForSelector('#app[data-ready]')
    await page.evaluate(() => document.fonts.ready)
    const get = (s: string) => page.locator(s).first()
    const click = async (s: string) => get(s).click()
    const capture = async (name: string) => {
      const result = await page.evaluate(() => {
        const rgba = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
        const luma = (rgb: number[]) =>
          rgb
            .slice(0, 3)
            .map((x) => x / 255)
            .reduce(
              (a, v, i) =>
                a +
                (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i],
              0,
            )
        const color = (front: number[], back: number[]) =>
          back.map((v, k) => v * (1 - (front[3] ?? 1)) + front[k] * (front[3] ?? 1))
        const problems = new Set<string>()
        let checked = 0,
          min = 100
        const root = document.querySelector('dialog[open]') ?? document.body
        for (const el of root.querySelectorAll<HTMLElement>('button,a,input,select,summary')) {
          if (!el.getClientRects().length) continue
          // Chromium can retain nonzero geometry for hidden details content.
          // Check the summary here and exercise every link after expansion.
          if (el.closest('details:not([open])') && !el.checkVisibility()) continue
          if (
            !el.innerText.trim() &&
            !el.getAttribute('aria-label') &&
            !el.getAttribute('aria-labelledby') &&
            !el.title &&
            !el.closest('label')
          )
            problems.add('Unnamed ' + el.tagName + ' ' + el.id)
        }
        for (const el of root.querySelectorAll<HTMLElement>('*')) {
          if (
            !(el instanceof HTMLElement) ||
            el.closest('#labels,.marker') ||
            !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
          )
            continue
          const text = Array.from(el.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent)
            .join('')
            .trim()
          if (!text) continue
          const box = el.getBoundingClientRect()
          if (
            !box.height ||
            box.bottom < 0 ||
            box.top >= innerHeight ||
            box.left >= innerWidth ||
            box.right <= 0
          )
            continue
          const fg = getComputedStyle(el)
          const layers: number[][] = []
          for (let parent: HTMLElement | null = el; parent; parent = parent.parentElement) {
            const css = getComputedStyle(parent)
            if (css.backgroundImage !== 'none' || +css.opacity < 0.999) break
            const bg = rgba(css.backgroundColor)
            layers.push(bg)
            if (bg.length === 3 || (bg[3] ?? 0) > 0.94) break
          }
          const top = layers.at(-1)
          if (!top || top.length < 3 || (top[3] ?? 1) < 0.94) continue
          const bg = layers.reverse().reduce((a, c) => color(c, a), [255, 255, 255])
          const l1 = luma(color(rgba(fg.color), bg)),
            l2 = luma(bg)
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
          const size = parseFloat(fg.fontSize)
          const needed = size >= 24 || (+fg.fontWeight >= 700 && size >= 18.667) ? 3 : 4.5
          min = Math.min(min, ratio)
          checked++
          if (ratio + 1e-5 < needed)
            problems.add(
              'Contrast ' +
                ratio.toFixed(2) +
                ' of ' +
                needed +
                ' ' +
                el.className +
                ' ' +
                text.slice(0, 48),
            )
        }
        if (document.body.scrollWidth > innerWidth + 1) problems.add('Page overflow')
        return { checked, min, problems: [...problems] }
      })
      if (result.problems.length) console.log(name, width, result.problems)
      report.push({ name: name + '-' + width, ...result })
      await page.screenshot({ path: dest + width + '-' + name + '.png' })
    }
    const expand = async () => {
      if (mobile && (await get('#drawer').getAttribute('aria-expanded')) !== 'true')
        await click('#drawer')
    }
    await capture('home')
    await get('#scene').focus()
    await page.keyboard.press('ArrowRight')
    await page.waitForSelector('#keyboard-target:visible')
    await expand()
    const term = get('#detail button.term')
    await term.scrollIntoViewIfNeeded()
    if (mobile) await term.tap()
    else await term.focus()
    await page.waitForSelector('#key-note:visible')
    const box = await get('#key-note').boundingBox()
    assert(
      box &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= width + 1 &&
        box.y + box.height <= height + 1,
    )
    assert.equal(await get('#key-note').innerText(), await term.getAttribute('aria-description'))
    await capture('help')
    await page.keyboard.press('Escape')
    assert(!(await get('#key-note').isVisible()))
    await click('#info')
    await get('.terms summary').focus()
    await page.keyboard.press('Enter')
    assert(await get('.terms[open] dd').isVisible())
    await get('.terms[open] dd').scrollIntoViewIfNeeded()
    await capture('glossary')
    await get('.terms[open] dd').last().scrollIntoViewIfNeeded()
    const close = await get('#close').boundingBox()
    assert(close && close.y > 0 && close.y < height / 3, 'Close control should stay visible')
    if (mobile) await get('#close').tap()
    else await page.keyboard.press('Escape')
    await get('#tab-trace').focus()
    const tab = async (key: string, expected: string) => {
      await page.keyboard.press(key)
      const selector = '#tab-' + expected
      await page.waitForSelector(selector + '[aria-selected=true]')
      assert(await get(selector).evaluate((e) => document.activeElement === e))
    }
    await tab('ArrowRight', 'fix')
    await capture('fix')
    await tab('End', 'prove')
    await capture('prove')
    await tab('Home', 'trace')
    await tab('ArrowLeft', 'prove')
    await tab('ArrowRight', 'trace')
    await tab('ArrowRight', 'fix')
    await expand()
    if (await get('#auto-design').isVisible()) {
      await get('#compare-design').focus()
      await page.keyboard.press('Enter')
      await page.waitForSelector('#dialog[open] .budget-choice')
      await capture('capital')
      for (const group of ['budget-study', 'time-study', 'price-study', 'phase-study']) {
        const name =
          group === 'budget-study'
            ? 'See the paired building counts'
            : group === 'time-study'
              ? 'Check each storm and time window'
              : group === 'price-study'
                ? 'Check the price cases'
                : 'Compare the stages across storms'
        const link = page.getByRole('link', { name, exact: true })
        assert.equal(await link.count(), 0, 'Collapsed content in the accessibility tree')
        const prompt = get('.' + group + ' summary')
        await prompt.focus()
        await page.keyboard.press('Enter')
        const study = get('.' + group + '[open]')
        await study.waitFor()
        await study.evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }))
        assert(await study.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        assert.equal(await link.count(), 1, 'An open section must expose its named link')
        await capture(group)
        await page.keyboard.press('Enter')
        assert.equal(await study.count(), 0)
        assert.equal(await link.count(), 0)
      }
      await page.keyboard.press('Escape')
      await page.waitForSelector('#dialog[open]', { state: 'detached' })
      assert(await get('#compare-design').evaluate((n) => document.activeElement === n))
      await click('#auto-design')
      const handle = get('#split-handle')
      await handle.waitFor()
      if (mobile && (await get('#drawer').getAttribute('aria-expanded')) === 'true')
        await click('#drawer')
      await handle.focus()
      for (const [key, n] of [
        ['Home', 8],
        ['ArrowUp', 13],
        ['End', 92],
        ['ArrowLeft', 87],
      ] as const) {
        await page.keyboard.press(key)
        assert.equal(await handle.getAttribute('aria-valuenow'), String(n))
      }
      await capture('comparison')
      await get('#depth-change').focus()
      await page.keyboard.press('Enter')
      await page.waitForSelector('.difference-key:visible')
      await capture('depth-change')
      await get('#tour').focus()
      await page.keyboard.press('Enter')
      assert(await get('#tour-pause').evaluate((e) => e === document.activeElement))
      await page.keyboard.press('Enter')
      assert.equal(await get('#tour-pause').innerText(), 'Resume')
      for (let i = 0; i < 6; i++) {
        if (i > 0) await get('#next').press('Enter')
        await page.waitForSelector('#app[data-stage="' + i + '"]')
        if (i === 2) await page.waitForSelector('.ranked')
        if (i === 3) await page.waitForSelector('.pair-summary')
        if (i === 5) await page.waitForSelector('#tour-drawing svg')
        if (i > 0) assert(await get('#next').evaluate((e) => e === document.activeElement))
        await capture('tour-' + i)
      }
      await get('#tour-export').press('Enter')
      await page.waitForSelector('#print-report:enabled')
      await capture('report')
      await page.keyboard.press('Escape')
      await page.waitForSelector('dialog', { state: 'hidden' })
      assert(
        await get('#tour').evaluate((e) => e === document.activeElement),
        'Return focus after closing tour report',
      )
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  writeFileSync(dest + 'readings.json', JSON.stringify(report, null, 2) + '\n')
  console.log(
    'Checked',
    report.reduce((n, r) => n + r.checked, 0),
    'text runs in',
    report.length,
    'states',
  )
  assert(!report.some((r) => r.problems.length), 'Review access/readings.json')
} finally {
  await browser.close()
  await server.close()
}
