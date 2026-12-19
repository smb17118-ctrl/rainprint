/** Inspect what Pages will actually serve, even on a checkout that has no
 * private handoff, voice model, native compiler or long-running study cache. */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = resolve('dist')
const read = (path: string) => readFileSync(join(root, path))
function inventory(base: string): string[] {
  const collect = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
      const name = join(dir, item.name)
      assert(!item.isSymbolicLink(), 'Unresolved link in release ' + name)
      if (item.isDirectory()) return collect(name)
      return [relative(base, name).replaceAll('\\', '/')]
    })
  return collect(base)
}
const names = inventory(root)
const entries = new Set(names)
for (const required of [
  'index.html',
  'THIRD_PARTY.txt',
  'poster.jpg',
  'rainprint.svg',
  'scenarios/hollis/site.json',
])
  assert(entries.has(required), required + ' missing')
for (const file of inventory('public')) {
  assert(entries.has(file), 'Missing distributed file ' + file)
  assert(
    readFileSync(join('public', file)).equals(read(file)),
    'Distributed source differs for ' + file,
  )
}
const html = read('index.html').toString()
if (process.env.GITHUB_SHA && /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA)) {
  assert(
    html.includes('name="rainprint-revision" content="' + process.env.GITHUB_SHA + '"'),
    'Missing release revision',
  )
}
const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
assert(assets.some((name) => name.endsWith('.js')))
for (const link of assets) {
  assert(
    link.startsWith('./') && entries.has(link.slice(2)),
    'Not resolvable below the repository base path: ' + link,
  )
}
const sizes = { scenario: 0, allScriptsGzip: 0, assets: 0 }
for (const file of names) {
  assert(
    !/(?:^|\/)(?:\.[^/]+|submission|node_modules|test-results|scripts|tests)(?:\/|$)|\.(?:map|ts|py|c|dll|exe)$/.test(
      file,
    ),
    'Unexpected source or private file in dist: ' + file,
  )
  const size = statSync(join(root, file)).size
  assert(size > 0, 'Empty artifact ' + file)
  if (file.startsWith('scenarios/hollis/')) sizes.scenario += size
  if (file.startsWith('assets/')) sizes.assets += size
  if (!file.endsWith('.js')) continue
  const code = read(file)
  sizes.allScriptsGzip += gzipSync(code, { level: 9 }).length
  assert(!code.includes('rainprintFrame'), 'Only the cinema build may expose the recording clock')
}
assert(sizes.scenario <= 30000000, 'Scenario A exceeds 30 MB')
assert(sizes.allScriptsGzip <= 1500000, 'The complete compressed script set exceeds 1.5 MB')
console.log('Build check', names.length, 'files. Bytes', sizes)
