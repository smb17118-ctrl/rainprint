/** Rebuild the release from the running application. The script supports
 * independent passes for reviewing the board, speech and deterministic frames.
 * Masters can be staged for local review before replacing a handoff. */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { build } from 'vite'
import { manifest, filmFolder, type Script } from './film.ts'

const argv = process.argv.slice(2)
const flag = (arg: string) => argv.includes('--' + arg)
const run = (...a: string[]) => {
  const child = spawnSync(process.execPath, a, { stdio: 'inherit' })
  if (child.error) throw child.error
  if (child.status !== 0) throw Error(a.join(' ') + ' failed')
}
const python = (...a: string[]) => run('scripts/python.ts', ...a)
const script = JSON.parse(readFileSync('results/film.json', 'utf8')) as Script
if (!script.cues[0]?.scene) {
  run('scripts/capture.ts', ...argv)
} else {
  const silent = flag('silent-only'),
    board = flag('board')
  const target = flag('stage') ? filmFolder + 'cuts/' : 'submission/'
  run('scripts/check-claims.ts')
  mkdirSync(target, { recursive: true })
  const { result } = manifest()
  const { fps, seconds } = result
  const key = createHash('sha256').update(JSON.stringify(result)).digest('hex')
  const marker = filmFolder + 'frames/cues.sha256'
  if (!flag('encode-only') && !flag('audio-only')) {
    await build({ mode: 'cinema', build: { outDir: filmFolder + 'build', emptyOutDir: true } })
    if (board) run('scripts/cinema.ts', '--board')
    else {
      run('scripts/cinema.ts')
      writeFileSync(marker, key + '\n')
    }
  }
  if (!board && !flag('frames-only')) {
    if (!silent) {
      python('data-pipeline/voice.py')
      python('data-pipeline/narrate.py')
    }
    if (!flag('audio-only')) {
      assert(
        existsSync(marker) && readFileSync(marker, 'utf8').trim() === key,
        'Capture frames with the same cue sheet before encoding',
      )
      const file = target + 'rainprint_captioned.mp4'
      if (!flag('remix'))
        python('scripts/encode.py', filmFolder + 'frames/', String(fps), String(seconds), file)
      if (!silent)
        python(
          'scripts/mux.py',
          file,
          filmFolder + 'voice.wav',
          target + 'rainprint_demo.mp4',
          String(seconds),
        )
      console.log('Local output', target)
    }
  }
}
