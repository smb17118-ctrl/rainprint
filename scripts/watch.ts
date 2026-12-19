/** The static film viewer uses the same cue sheet as the voice and captions.
 * All links continue to work as native media fragments without JavaScript. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { esc } from '../src/view/icons.ts'
import { repo } from '../src/data.ts'
import { readStory, type Film, type Cue } from './film.ts'
const title: Record<string, string> = {
  rain: 'Hollis',
  point: 'Trace',
  paint: 'Fix',
  prove: 'Prove',
  report: 'Export',
}
const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
export function watchPage(film: Film) {
  const link = (cue: Cue, chapter = false) => {
    const label = chapter ? title[cue.scene] : cue.line
    if (!label || !/^[a-z]+$/.test(cue.scene)) throw new Error('Missing caption or scene')
    return `<a href="demo.mp4#t=${cue.start}" data-scene="${cue.scene}" data-start="${cue.start}"><span class="time">${clock(cue.start)}</span><span>${chapter ? '' : '<span class="source">' + esc(cue.label) + '</span>'}<span class="line">${esc(label)}</span></span></a>`
  }
  const chapters = film.cues.filter((c) => title[c.scene])
  if (chapters.length !== Object.keys(title).length) throw new Error('Missing chapters')
  return readFileSync('scripts/watch.html', 'utf8')
    .replaceAll('\r\n', '\n')
    .replaceAll('{{repo}}', repo)
    .replaceAll('{{duration}}', clock(film.seconds))
    .replace('{{chapters}}', () => chapters.map((c) => link(c, true)).join('\n'))
    .replace('{{transcript}}', () => film.cues.map((c) => link(c)).join('\n'))
}

const page = 'public/watch.html'
export function checkViewer(write = false) {
  if (!existsSync('public/demo.mp4')) {
    if (existsSync(page)) throw Error('Player is missing its film')
    return
  }
  const expected = watchPage(readStory())
  if (write) writeFileSync(page, expected)
  else if (readFileSync(page, 'utf8').replaceAll('\r\n', '\n') !== expected)
    throw Error('Player does not match the verified film. Regenerate it with node scripts/watch.ts')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!existsSync('public/demo.mp4'))
    throw Error('Install public/demo.mp4 before generating the player.')
  checkViewer(true)
  checkViewer()
  console.log('Film page written and checked.')
}
