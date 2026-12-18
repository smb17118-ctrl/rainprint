import { launch } from './browser.ts'
import { localServer } from './preview.ts'
import { mkdirSync } from 'node:fs'
const stage = process.argv[2] ?? 'latest'
const root = '.agent/screens/'
mkdirSync(root, { recursive: true })
const site = await localServer()
const browser = await launch()
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    ...(process.argv.includes('--many')
      ? [
          [1280, 720],
          [1920, 1080],
          [834, 1112],
          [360, 678],
        ]
      : []),
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.on('console', (e) => {
      if (e.type() !== 'debug') console.log(e.type(), e.text().slice(0, 900))
    })
    page.on('pageerror', (e) => console.error(e))
    const start = performance.now()
    await page.goto(site.url + '?still=1' + (process.argv[3]?.startsWith('&') ? process.argv[3] : ''))
    await page.waitForSelector('#app[data-ready]', { timeout: 15000 })
    console.log(
      width,
      await page.locator('#app').getAttribute('data-mode'),
      Math.round(performance.now() - start) + ' ms',
    )
    await page.evaluate(() => document.fonts.ready)
    const save = async (name: string) => {
      await page.waitForTimeout(280)
      await page.screenshot({ path: root + stage + '-' + width + name + '.png' })
    }
    await save('')
    console.log(
      await page
        .locator('#detail')
        .evaluate((el) => [el.scrollHeight, el.clientHeight, el.scrollWidth, el.clientWidth]),
    )
    if (process.argv.includes('--tabs')) {
      for (const tab of ['fix', 'prove']) {
        await page.locator('#tab-' + tab).click()
        if (width < 761 && tab === 'fix') await page.locator('#drawer').click()
        await save('-' + tab)
      }
      await page.locator('#scorecard').click()
      await save('-gates')
      await page.locator('#close').click()
      await page.locator('#tour').click()
      await save('-tour')
    }
    await page.close()
  }
} finally {
  await browser.close()
  await site.close()
}
