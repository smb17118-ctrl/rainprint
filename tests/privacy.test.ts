import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

test('tracked files exclude private work, keys, owner columns and raw caches', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  const issues: string[] = []
  for (const path of files) {
    if (
      /^(\.agent|submission|\.cache|\.venv|\.tools|node_modules|dist|test-results|\.env)(\/|$)/.test(
        path,
      )
    )
      issues.push(path + ' private location')
    if (/\.(png|jpe?g|gif|webp|mp4|pdf|woff2?)$/i.test(path)) continue
    const data = readFileSync(path)
    const text = path.endsWith('.gz') ? gunzipSync(data).toString('utf8') : data.toString('utf8')
    if (
      /(?:gh[pousr]_[\w]{35,}|github_pat_[\w]{60,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[A-Z0-9]{16}\b|\bsk-(?:proj-)?[\w-]{32,}|https?:\/\/[^\s/]+:[^\s/@]+@)/.test(
        text,
      )
    )
      issues.push(path + ' suspicious credential')
    if (
      /^(public|results)\//.test(path) &&
      /"(ownername|owner_name|owner|contact|first_name|last_name|e_?mail|phone|telephone)"\s*:/i.test(
        text,
      )
    )
      issues.push(path + ' personal fields')
  }
  assert.deepEqual(issues, [])
})
