import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { posix } from 'node:path'
import test from 'node:test'
import { live, repo } from '../src/data.ts'

// Resolve references against the exact spelling that GitHub will serve, even
// on systems where a different filename case would work in a local preview.
function checkPath(target: string) {
  assert(!posix.isAbsolute(target) && !target.startsWith('../') && !target.includes('\\'), target)
  let parent = '.'
  for (const piece of target.split('/')) {
    if (!piece || piece === '.') continue
    assert(readdirSync(parent).includes(piece), 'Missing ' + target)
    parent = posix.join(parent, piece)
  }
  const stat = statSync(parent)
  assert(stat.isDirectory() || stat.size > 0, 'Empty ' + target)
}
function anchor(file: string, fragment: string) {
  const titles = [...readFileSync(file, 'utf8').matchAll(/^#{1,6} (.+)$/gm)]
  return titles.some(
    (m) =>
      m[1]
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_ -]/gu, '')
        .replaceAll(' ', '-') === fragment,
  )
}
function follow(file: string, raw: string) {
  if (raw.startsWith(live)) {
    const url = new URL(raw)
    const name = decodeURIComponent(url.pathname.slice(new URL(live).pathname.length))
    if (name) checkPath('public/' + name)
    if (url.searchParams.has('show'))
      assert(
        ['report', 'plan', 'compare', 'prove', 'tour', 'trace'].includes(url.searchParams.get('show')!),
      )
    return
  }
  const rawRoot = repo.replace('github.com/', 'raw.githubusercontent.com/') + '/main/'
  if (raw.startsWith(rawRoot)) {
    file = 'README.md'
    raw = raw.slice(rawRoot.length)
  }
  if (raw.startsWith(repo + '/blob/main/') || raw.startsWith(repo + '/tree/main/')) {
    file = 'README.md'
    raw = raw.slice((repo + '/blob/main/').length)
  }
  if (/^https?:\/\//.test(raw)) return
  const [link, fragment] = raw.split('#')
  const target = link ? posix.join(posix.dirname(file), decodeURIComponent(link)) : file
  checkPath(target)
  if (fragment && target.endsWith('.md'))
    assert(anchor(target, decodeURIComponent(fragment)), 'Missing anchor ' + target + '#' + fragment)
}
test('the public explanation, exports and tour links resolve against the release', () => {
  const documents = [
    'README.md',
    ...readdirSync('docs')
      .filter((name) => name.endsWith('.md'))
      .map((name) => 'docs/' + name),
  ]
  if (existsSync('submission/DEVPOST.md')) documents.push('submission/DEVPOST.md')
  const problems: string[] = []
  for (const file of documents) {
    const copy = readFileSync(file, 'utf8')
    for (const m of copy.matchAll(/\]\(([^\s)]+)\)/g)) {
      const href = m[1]
      try {
        follow(file, href)
      } catch (error) {
        problems.push(file + ' → ' + href + ' · ' + String(error))
      }
    }
  }
  for (const file of readdirSync('src/view').filter((name) => name.endsWith('.ts'))) {
    const body = readFileSync('src/view/' + file, 'utf8')
    for (const [, target] of body.matchAll(/foot\('[^']+',\s*'([^']+)'\)/g)) follow('README.md', target)
  }
  assert.deepEqual(problems, [])
})

test('in-app documentation links must resolve to a real heading', () => {
  assert.throws(
    () => follow('README.md', 'docs/DESIGN_RESULTS.md#nonexistent-section'),
    /Missing anchor/,
  )
  assert.throws(() => follow('README.md', 'docs/design_results.md#nonexistent-section'), /Missing docs/)
})
