/** Film text, still capture and offline speech have one source of truth.
 * No audio or footage is sent to a service. */
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { Register } from './claims.ts'
import { prose } from './writing.ts'

export const filmFolder = '.cache/media/release/'
export type Script = {
  seconds: number
  fps: number
  cues: { scene: string; start: string; end: string; copy: string }[]
}
export type Cue = { scene: string; start: number; end: number; label: string; line: string }
export type Film = { seconds: number; fps: number; cues: Cue[] }
export const secondsOf = (value: string) => {
  assert(/^\d+:\d\d$/.test(value))
  const [m, s] = value.split(':').map(Number)
  assert(s < 60)
  return m * 60 + s
}
export function story(source: Script, partial = false): Film {
  const { seconds, fps } = source
  const r = new Register()
  let tail = 0
  const scenes = new Set<string>()
  const cues = source.cues.map((c) => {
    const start = secondsOf(c.start),
      end = secondsOf(c.end)
    assert(start === tail && end > start && end <= 180)
    assert(/^[a-z]+$/.test(c.scene) && !scenes.has(c.scene))
    scenes.add(c.scene)
    tail = end
    let text = ''
    try {
      text = prose(c.copy, r, 'submission/script.md').body
    } catch (e) {
      if (!partial) throw e
      console.warn('Unavailable draft cue', c.scene, String(e).slice(0, 112))
      return { scene: c.scene, start, end, label: 'Rehearsal', line: '' }
    }
    const [label, line, ...rest] = text.split(' — ')
    assert(!rest.length && label && line && !text.includes('{{') && !text.includes('\n'))
    return { scene: c.scene, start, end, label, line }
  })
  assert(tail === seconds && Number.isInteger(fps) && fps >= 12 && fps <= 60)
  return { seconds, fps, cues }
}
export function readStory(draft = false): Film {
  return story(
    JSON.parse(readFileSync(draft ? '.agent/final-film.json' : 'results/film.json', 'utf8')),
    draft,
  )
}
export function manifest(draft = false) {
  const result = readStory(draft)
  mkdirSync(filmFolder, { recursive: true })
  const style = draft ? 'rehearsal' : 'voice'
  const file = filmFolder + style + '.json'
  writeFileSync(file, JSON.stringify(result, null, 2) + '\n')
  const stamps = result.cues.map(({ start, end, line }) => ({ start, end, line }))
  if (!draft) {
    const time = (t: number) =>
      '00:' +
      String(Math.floor(t / 60)).padStart(2, '0') +
      ':' +
      String(t % 60).padStart(2, '0') +
      ',000'
    mkdirSync('submission', { recursive: true })
    writeFileSync(
      'submission/rainprint.srt',
      stamps
        .map((c, i) => i + 1 + '\n' + time(c.start) + ' --> ' + time(c.end) + '\n' + c.line + '\n')
        .join('\n'),
    )
  }
  console.log(
    result.cues.filter((c) => c.line).length,
    'cues available,',
    result.seconds,
    'seconds.',
    file,
  )
  return { result, file }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  manifest(process.argv.includes('--rehearse'))
