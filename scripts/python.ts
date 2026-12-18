import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
const local = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python'
const cmd = existsSync(local) ? local : process.platform === 'win32' ? 'python' : 'python3'
const child = spawnSync(cmd, ['-X', 'utf8', '-u', ...process.argv.slice(2)], { stdio: 'inherit' })
if (child.error) throw child.error
process.exitCode = child.status ?? 1
