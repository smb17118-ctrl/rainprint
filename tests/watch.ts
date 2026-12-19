import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { readStory } from '../scripts/film.ts'
import { live } from '../src/data.ts'

const remote = process.argv.includes('--live')
const dir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'dist'
const edge = process.argv.includes('--edge')
const story = process.argv.includes('--preview') ? undefined : readStory()
const server = remote
  ? undefined
  : await preview({ build: { outDir: dir }, preview: { host: '127.0.0.1', port: 0, open: false } })
const url = (server?.resolvedUrls!.local[0] ?? live) + 'watch.html'
const root = 'test-results/' + (remote ? 'live-' : '') + 'watch/' + (edge ? 'edge-' : '')
mkdirSync(root.substring(0, root.lastIndexOf('/')), { recursive: true })
const browser = edge ? await chromium.launch({ channel: 'msedge', headless: true }) : await launch()
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [768, 920],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width < 600,
      hasTouch: width < 600,
    })
    const issues: string[] = []
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) issues.push(r.url())
    })
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      const video = page.locator('#film')
      const segments = page.locator('nav a')
      await page.waitForFunction(
        () => {
          const el = document.querySelector('video')!
          return el.readyState > 0 || !!el.error
        },
        null,
        { timeout: 90000 },
      )
      const status = await video.evaluate((el: HTMLVideoElement) => ({
        error: el.error?.message,
        duration: el.duration,
        paused: el.paused,
        w: el.videoWidth,
        h: el.videoHeight,
        source: el.currentSrc,
      }))
      await page.screenshot({ path: root + width + '-poster.png' })
      const copy = await page.locator('.lines a').evaluateAll((a) =>
        a.map((el) => ({
          text: el.querySelector('.line')!.textContent,
          label: el.querySelector('.source')!.textContent,
          start: Number(el.getAttribute('data-start')),
          link: el.getAttribute('href'),
        })),
      )
      assert(status.paused)
      assert.equal(await segments.count(), 5)
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1))
      for (const entry of copy) assert.equal(entry.link, 'demo.mp4#t=' + entry.start)
      if (story)
        assert.deepEqual(
          copy.map((v) => [v.text, v.label, v.start]),
          story.cues.map((c) => [c.line, c.label, c.start]),
        )
      if (status.error) {
        assert(await page.locator('#unavailable a').isVisible())
        if (!process.argv.includes('--transcript')) throw Error(status.error)
        console.log(width, 'Native codec missing. Complete transcript and download available.')
        continue
      }
      if (story) assert(Math.abs(status.duration - story.seconds) < 0.1)
      assert(Math.abs(status.w / status.h - 16 / 9) < 0.005)
      await page.locator('#start').click()
      await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.1)
      await video.evaluate((el: HTMLVideoElement) => el.pause())
      assert(await page.locator('#start').isHidden())
      for (const target of [1, 2, 3, 4, 0]) {
        const section = segments.nth(target)
        const name = await section.getAttribute('data-scene')
        const time = Number(await section.getAttribute('data-start'))
        await section.press('Enter')
        await page.waitForFunction(
          (t) => {
            const film = document.querySelector('video')!
            return !film.paused && !film.seeking && film.currentTime > t + 0.12
          },
          time,
          { timeout: 45000 },
        )
        await video.evaluate((el: HTMLVideoElement) => el.pause())
        assert.equal(await page.locator('.lines a[aria-current]').getAttribute('data-scene'), name)
        assert.equal(await section.getAttribute('aria-current'), 'true')
        assert(await page.locator('#unavailable').isHidden())
        if (target === 2) await page.screenshot({ path: root + width + '-fix.png' })
      }
      const last = page.locator('.lines a').last()
      await last.click()
      await page.waitForFunction(() => {
        const film = document.querySelector('video')!
        return !film.paused && !film.seeking
      })
      await video.evaluate((el: HTMLVideoElement) => el.pause())
      assert.equal(await last.getAttribute('aria-current'), 'true')
      assert.deepEqual(issues, [])
      console.log(
        width,
        status.w,
        status.h,
        status.duration,
        'All chapters, transcript and playback passed.',
      )
    } catch (e) {
      await page.screenshot({ path: root + width + '-failure.png' })
      console.error(issues)
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
