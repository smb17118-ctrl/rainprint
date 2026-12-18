/** Usage: node scripts/parse-comparison.ts <path-to-prototype-stdout> */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const input = readFileSync(process.argv[2], 'utf8')
assert.match(input, /RESULT: ALL GATES PASSED/)
const A4 = [...input.matchAll(/^\s+(0\.\d+)\s+(\d+) m\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/gm)].map(
  ([, slope, dx, chen, audusse, inertial]) => ({
    slope: +slope,
    dx: +dx,
    chen: +chen,
    audusse: +audusse,
    inertial: +inertial,
  }),
)
const A3 = [...input.matchAll(/A3 uniform S=([\d.]+).*?Fr=[\d.]+\s+(\S+).*?err=([\d.]+)%/g)].map(
  ([, slope, method, percent]) => ({ slope: +slope, method, percent: +percent }),
)
assert.equal(A4.length, 12)
assert.equal(A3.length, 6)
mkdirSync('results', { recursive: true })
writeFileSync('results/comparison.json', JSON.stringify({ A3, A4 }, null, 2) + '\n')
