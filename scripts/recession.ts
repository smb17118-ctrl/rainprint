/** One independent adaptive GPU run per plan and design event. Keep all
 * checkpoints local until the entire factorial comparison passes. */
import { digestBytes as digest, studySource } from './recession-source.ts'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { launch } from './browser.ts'
import { experiments } from './reference-suite.ts'
import { ready, runPath } from './batch.ts'
import { folder, json } from './local-site.ts'
import { keys } from '../src/model/portfolios.ts'
import { designStorms } from '../src/model/hydrology.ts'
import type { Run } from '../src/model/simulate.ts'
import type { follow } from './recession-browser.ts'
import {
  checkContinuation,
  columns,
  type RecessionCase,
  type RecessionFile,
} from './recession-study.ts'

const work = '.cache/recession/'
const jobs = experiments(
  ['base', ...keys],
  designStorms().map((s) => s.id),
)
const runs: RecessionCase[] = []
for (const { job } of jobs)
  if (!ready(job)) throw Error('Compute the design storm references first: ' + job.storm)
mkdirSync(work, { recursive: true })
let raster: Buffer | undefined
const server = await createServer({
  configFile: false,
  base: '/',
  cacheDir: work + 'vite',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [
    {
      name: 'follow-up',
      configureServer(s) {
        s.middlewares.use((request, response, next) => {
          if (request.url === '/follow') {
            response.setHeader('Content-Type', 'text/html')
            response.end(
              '<!DOCTYPE html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="module" src="/scripts/recession-browser.ts"></script>',
            )
          } else if (request.url === '/cpu-peak' && raster) {
            response.setHeader('Content-Type', 'application/octet-stream')
            response.setHeader('Cache-Control', 'no-store')
            response.end(raster)
          } else next()
        })
      },
    },
  ],
})
try {
  await server.listen()
  const browser = await launch()
  try {
    for (const { job, name: plan } of jobs) {
      const storm = job.storm
      const key = plan + '-' + storm
      const raw = readFileSync(folder + key + '.json')
      const ref = JSON.parse(raw.toString('utf8')) as Run
      raster = readFileSync(runPath(job) + 'peak.bin')
      const hashes = { source: studySource(job), raster: digest(raster), replay: digest(raw) }
      const path = work + key + '.json'
      const previous = existsSync(path) ? json<RecessionCase>(path) : undefined
      if (
        previous &&
        previous.source === hashes.source &&
        previous.raster === hashes.raster &&
        previous.replay === hashes.replay &&
        previous.storm === storm &&
        previous.plan === plan &&
        !process.argv.includes('--refresh')
      ) {
        checkContinuation(previous, ref)
        runs.push(previous)
        console.log('Checked cache', key)
        continue
      }
      const faults: string[] = []
      const page = await browser.newPage()
      page.on('console', (m) => {
        if (m.type() === 'error') faults.push(m.text())
        if (m.type() === 'log') console.log(key, m.text())
      })
      page.on('pageerror', (e) => faults.push(e.message))
      page.on('response', (r) => {
        if (r.status() >= 400) faults.push(r.url())
      })
      try {
        await page.goto(server.resolvedUrls!.local[0] + 'follow')
        await page.waitForFunction(
          () => typeof (window as unknown as { follow: typeof follow }).follow === 'function',
        )
        const result = await page.evaluate(
          (job) => (window as unknown as { follow: typeof follow }).follow(job),
          job,
        )
        if (faults.length) throw Error(faults.join(', '))
        const run: RecessionCase = { storm, plan, ...hashes, ...result }
        const errors = checkContinuation(run, ref)
        console.log(key, 'reference errors', JSON.stringify(errors))
        writeFileSync(path, JSON.stringify(run) + '\n')
        runs.push(run)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
const file: RecessionFile = { columns, runs }
writeFileSync('results/recession.json', JSON.stringify(file) + '\n')
console.log(runs.length, 'post-rain continuations checked')
