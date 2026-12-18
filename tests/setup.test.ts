import test from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

test('design-phase provenance remains in the reference', () => {
  const source = readFileSync('reference/rainprint_ref.c')
  assert.match(source.toString(), /Anthropic Claude/)
  assert.match(source.toString(), /2026-12-17\/18/)
  assert.equal(
    createHash('sha256').update(source).digest('hex'),
    '021785596dae2ae95dd2fed9b7b44efaaf8ac180291032838c1310c4d3d54784',
  )
})

test('research notes, raw data and submission stay private', () => {
  const ignored = readFileSync('.gitignore', 'utf8').split(/\r?\n/)
  for (const rule of ['/.cache/', '/.agent/', '/submission/', '/.tools/', '/.venv/'])
    assert.ok(ignored.includes(rule), rule)
})
