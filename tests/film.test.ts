import { strict as assert } from 'node:assert'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { story, secondsOf, type Script } from '../scripts/film.ts'
import { watchPage } from '../scripts/watch.ts'

const cue = {
  scene: 'rain',
  start: '0:00',
  end: '0:06',
  copy: 'HOLLIS   /   OPENING — FloodNet recorded {{@measured}} inches of water.',
}
const film = { seconds: 6, fps: 24, cues: [cue] }

test('burned captions pull the same measurement as the evidence ledger', () => {
  const release = story(film)
  assert.equal(release.cues[0].line, 'FloodNet recorded 46.14 inches of water.')
  assert.equal(release.cues[0].label, 'HOLLIS   /   OPENING')
  assert.throws(() =>
    story({ ...film, cues: [{ ...cue, copy: cue.copy.replace('{{@measured}}', '46.14') }] }),
  )
  assert.throws(() =>
    story({ ...film, cues: [{ ...cue, copy: cue.copy.replace('HOLLIS', 'HOLLIS 2') }] }),
  )
  assert.throws(() =>
    story({ ...film, cues: [{ ...cue, copy: cue.copy.replace('measured', 'noSuchNumber') }] }),
  )
})

test('movie cues have unique names and no overlap, holes, or overrun', () => {
  assert.equal(secondsOf('2:58'), 178)
  for (const bad of ['1:60', '0:5', '-1:00', '9:99', 'abc']) assert.throws(() => secondsOf(bad))
  const two = (s: string, name = 'flood') => ({
    seconds: 12,
    fps: 24,
    cues: [cue, { ...cue, scene: name, start: s, end: '0:12' }],
  })
  assert.equal(story(two('0:06')).seconds, 12)
  assert.throws(() => story(two('0:05')))
  assert.throws(() => story(two('0:07')))
  assert.throws(() => story(two('0:06', 'rain')))
  assert.throws(() => story({ ...film, seconds: 181, cues: [{ ...cue, end: '3:01' }] }))
  assert.throws(() => story({ ...film, seconds: 7 }))
})

const published = JSON.parse(readFileSync('results/film.json', 'utf8')) as Script
if (published.cues[0].scene)
  test('release story contains all three acts and the closing disclosure', () => {
    const f = story(published)
    assert(f.seconds <= 180 && f.fps === 24)
    assert.deepEqual(
      f.cues
        .filter((c) =>
          ['rain', 'point', 'ida', 'terrain', 'paint', 'prove', 'report', 'use'].includes(c.scene),
        )
        .map((c) => c.start),
      [0, 12, 30, 45, 75, 110, 145, 165],
    )
    assert.equal(f.cues.at(-1)!.scene, 'end')
    assert(f.cues.every((c) => c.line && !c.line.includes('Awaiting') && c.line.length < 155))
    assert(f.cues.some((c) => c.scene === 'matrix'))
    assert(f.cues.some((c) => c.scene === 'limits'))
  })

test('transcript and five native chapter links take their positions from the rendered cue sheet', () => {
  const reel = {
    seconds: 65,
    fps: 24,
    cues: ['rain', 'point', 'paint', 'prove', 'report'].map((scene, i) => ({
      scene,
      start: i * 13,
      end: (i + 1) * 13,
      label: 'A & B',
      line: 'The peak at <this> sensor.',
    })),
  }
  const html = watchPage(reel)
  assert(!html.includes('{{'))
  assert(html.includes('1:05'))
  assert(!html.includes('<this>'))
  assert.equal(html.match(/The peak at &lt;this&gt; sensor\./g)?.length, 5)
  for (const cue of reel.cues) assert.equal(html.split('href="demo.mp4#t=' + cue.start + '"').length, 3)
  assert.throws(() => watchPage({ ...reel, cues: reel.cues.slice(1) }), /Missing chapters/)
})
