// Optional batch accelerator. Browser production bundles contain no native code.
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
if (process.arch !== 'x64') throw new Error('The optional batch kernel requires x86-64 with AVX2')
const dir = resolve('.cache/native')
mkdirSync(dir, { recursive: true })
const ext = process.platform === 'win32' ? 'dll' : process.platform === 'darwin' ? 'dylib' : 'so'
const kernel = process.argv.includes('--tags') ? 'tags' : 'sweep'
const planning = process.argv.includes('--planning')
const args = [
  ...(planning ? ['-DSHORT_ROW=1'] : []),
  '-O3',
  '-mavx2',
  '-fno-math-errno',
  '-ffp-contract=off',
  '-shared',
  'scripts/native/' + kernel + '.c',
  '-o',
  resolve(dir, (planning ? 'planning' : kernel) + '.' + ext),
]
const local = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python'
const zig = existsSync(local) && spawnSync(local, ['-c', 'import ziglang']).status === 0
const c = spawnSync(
  zig ? local : 'clang',
  zig ? ['-m', 'ziglang', 'cc', ...args] : ['-fPIC', ...args],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      ZIG_GLOBAL_CACHE_DIR: resolve('.cache/zig'),
      ZIG_LOCAL_CACHE_DIR: resolve('.cache/zig-local'),
    },
  },
)
if (c.error) throw c.error
process.exitCode = c.status ?? 1
