import assert from 'node:assert/strict'
import test from 'node:test'
import { bindApp, display, Register, resolve, inputs } from '../scripts/claims.ts'
import { literalCopy, markdownCopy } from '../scripts/copy.ts'
import { prose, verifyWords } from '../scripts/writing.ts'
import { publications } from '../scripts/public-facts.ts'

test('Numeric claims must match their source, degree of rounding and visible context', () => {
  const r = new Register()
  const file = 'test.md'
  assert.equal(display(6000000.000000001, 'dollars in millions'), '6')
  assert.equal(display(6123456.78, 'dollars in millions'), '6.12345678')
  const a = prose(
    'Rainprint\nDepth **{{@measured}} in** for [the block](https://example.org/2026).',
    r,
    file,
  )
  assert.equal(verifyWords(file, a.body, a.uses, r), 1)
  for (const to of ['46.15 in', '46.14 cm', '−46.14 in', '46.14 in over 1 h', 'a measurement'])
    assert.throws(() => verifyWords(file, a.body.replace('46.14 in', to), a.uses, r))
  assert.throws(() => prose('Depth **46.14 in**', r, file))
  assert.throws(() => prose('Depth {{@unknown}}', r, file))
  const bad = new Register((f) =>
    f === 'results/observations.json' ? { storms: [{}, { peaks: [42] }] } : null,
  )
  assert.throws(() => bad.audit(r.facts))
})

test('Only checked JSON pointers and cited numeric fragments may enter public text', () => {
  const f = inputs()
  assert.throws(() => resolve('../.agent/notes.json#/value', f))
  assert.throws(() => resolve('results/observations.json#/not-a-key', f))
  assert.throws(() => resolve('publications/fake', f))
  assert.throws(() => display('No evidence', 'token 0'))
  for (const ref of Object.values(publications)) {
    assert.match(ref.url, /^https:\/\//)
    assert.match(ref.quote, /\d/)
    assert.match(ref.accessed, /^\d{4}-\d\d-\d\d$/)
  }
  const r = new Register()
  const a = prose(
    'Designed for {{@sewerRate}} in/h. Worldwide, {{@exposedBillions}} billion people.',
    r,
    'sample',
  )
  assert.deepEqual(markdownCopy('sample', a.body)[0].values, ['1.75', '1.81'])
})

test('The source scanner covers literal labels, markup, tooltips and accessible copy', () => {
  const source =
    'const d=\'Peaks within ±30%\'; const v=`<button aria-label="Timing within ±15 min">${d}</button>`'
  const scan = (s: string) => literalCopy('src/view/evidence.ts', s)
  assert.equal(bindApp(scan(source), new Register()).length, 2)
  assert.throws(() => bindApp(scan(source.replace('30%', '33%')), new Register()))
  assert.throws(() => bindApp(scan('let text="100 homes protected"'), new Register()))
})
