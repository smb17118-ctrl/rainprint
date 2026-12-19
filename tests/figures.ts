/** Render the exact report graphics outside the app CSS. Markdown readers
 * receive standalone XML, with no fonts or styles from the main site. */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { launch } from '../scripts/browser.ts'

const dir = 'test-results/figures/'
mkdirSync(dir, { recursive: true })
const browser = await launch()
const audit = []
try {
  for (const file of readdirSync('docs/media').filter((f) => f.endsWith('.svg'))) {
    const page = await browser.newPage({ deviceScaleFactor: 1 })
    await page.setContent('<style>body{margin:0}svg{display:block}</style>')
    const svg = readFileSync('docs/media/' + file, 'utf8')
    const size = await page.evaluate((xml) => {
      const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
      const error = doc.querySelector('parsererror')
      if (error) throw Error('SVG parsing failed ' + error.textContent)
      const root = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement
      if (!root.matches('svg[role=img]') || !root.querySelector('title'))
        throw Error('Missing figure description')
      if (root.querySelector('script,foreignObject,image,a,style,use'))
        throw Error('Expected self-contained chart')
      document.body.appendChild(root)
      const { width, height } = root.viewBox.baseVal
      root.style.width = width + 'px'
      root.style.height = height + 'px'
      return { width, height }
    }, svg)
    await page.setViewportSize(size)
    const stats = await page.evaluate(async () => {
      await document.fonts.ready
      const labels = [...document.querySelectorAll('text')].map((e) => {
        const { x, y, right, bottom, width, height } = e.getBoundingClientRect()
        return { caption: e.textContent?.trim(), x, y, right, bottom, width, height }
      })
      const clipped = labels.filter(
        (t) =>
          !t.caption ||
          !t.width ||
          !t.height ||
          t.x < -0.5 ||
          t.y < -0.5 ||
          t.right > innerWidth + 0.5 ||
          t.bottom > innerHeight + 0.5,
      )
      const collisions = []
      for (const [k, a] of labels.entries())
        for (const b of labels.slice(0, k)) {
          const x = Math.min(a.right, b.right) - Math.max(a.x, b.x)
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y)
          if (x > 0.5 && y > 1.5) collisions.push({ a: a.caption, b: b.caption, x, y })
        }
      return { labels: labels.length, clipped, collisions }
    })
    await page.screenshot({ path: dir + file + '.png' })
    audit.push({ file, ...size, ...stats })
    console.log(file, size, stats)
    await page.close()
  }
  writeFileSync(dir + 'checks.json', JSON.stringify(audit, null, 2) + '\n')
  assert(audit.length)
  for (const f of audit) {
    assert(f.labels > 5)
    assert.deepEqual(f.clipped, [], f.file + ' has clipped labels')
    assert.deepEqual(f.collisions, [], f.file + ' has overlapping labels')
  }
} finally {
  await browser.close()
}
