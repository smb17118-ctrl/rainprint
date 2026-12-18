import { mkdirSync, writeFileSync } from 'node:fs'
import { Flow, G } from '../src/model/flow.ts'
import { nse, sum } from '../src/model/statistics.ts'
import { urbanBed, runUntil, highRain } from './fixtures.ts'

function lake() {
  const g = new Flow(64, 64, 4)
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      const z =
        i > 20 && i < 26 && j > 30 && j < 40
          ? 6
          : 1.5 * Math.sin((6 * i) / 64) * Math.cos((5 * j) / 64) + (0.8 * ((i * 7 + j * 13) % 5)) / 5
      g.z[i + 64 * j] = z
      g.h[i + 64 * j] = Math.max(0, 2 - z)
    }
  for (let i = 0; i < 5000; i++) g.advance(0)
  let maxQ = 0,
    maxStage = 0
  for (let c = 0; c < g.size; c++) {
    maxQ = Math.max(maxQ, Math.abs(g.hu[c]), Math.abs(g.hv[c]))
    maxStage = Math.max(maxStage, Math.abs(g.h[c] - Math.max(0, 2 - g.z[c])))
  }
  return { pass: maxQ < 1e-10 && maxStage < 1e-10, steps: g.steps, maxQ, maxStage }
}

function closedBasin() {
  const g = urbanBed()
  runUntil(g, 1800, highRain)
  runUntil(g, 7200)
  const error = Math.abs(g.volume() - g.rainVolume) / g.rainVolume
  const bad = g.h.filter((h) => !(h >= 0 && Number.isFinite(h))).length
  return {
    pass: error < 1e-10 && bad === 0 && g.clip === 0,
    error,
    bad,
    clippedM3: g.clip,
    steps: g.steps,
    peakFinalM: Math.max(...g.h),
  }
}

function uniform(slope: number, q: number, n: number, dx: number, target: number) {
  const g = new Flow(200, 1, dx, { west: 'inflow', qin: q, east: 'open', slope })
  g.n.fill(n)
  for (let i = 0; i < 200; i++) g.z[i] = slope * dx * (199 - i)
  runUntil(g, Math.max(3600, 20 * 200 * dx))
  const normal = ((n * q) / Math.sqrt(slope)) ** 0.6
  const error = Math.max(...g.h.slice(60, 140).map((x) => Math.abs(x - normal) / normal))
  return { pass: error < target, normal, model: g.h[100], error, target }
}

function plane(slope: number, dx: number) {
  const length = 100,
    n = 0.02,
    nx = Math.round(length / dx)
  const g = new Flow(nx, 1, dx, { east: 'open', slope })
  g.n.fill(n)
  for (let i = 0; i < nx; i++) g.z[i] = slope * dx * (nx - i - 0.5)
  const a = Math.sqrt(slope) / n,
    m = 5 / 3
  const tc = ((length * highRain ** (1 - m)) / a) ** (1 / m)
  const end = 2.5 * tc,
    ds = tc / 100,
    qeq = highRain * length
  let next = 0
  const analytical: number[] = [],
    sim: number[] = []
  while (g.seconds < end) {
    g.advance(highRain, Math.min(ds, end - g.seconds + 1e-12))
    if (g.seconds >= next) {
      analytical.push(g.seconds < tc ? a * (highRain * g.seconds) ** m : qeq)
      sim.push(g.eastRate / dx)
      next += ds
    }
  }
  const tail = sim.slice(Math.floor(sim.length * 0.8))
  const equilibriumError = (sum(tail) / tail.length - qeq) / qeq
  const efficiency = nse(analytical, sim)!
  const target =
    slope === 0.005 ? 0.9 : slope === 0.02 ? 0.97 : slope === 0.05 && dx === 1 ? 0.95 : null
  const pass =
    (target === null || efficiency >= target) && (slope > 0.05 || Math.abs(equilibriumError) <= 0.005)
  return { slope, dx, efficiency, equilibriumError, target, pass }
}

function planes() {
  const rows = [0.005, 0.02, 0.05, 0.1].flatMap((s) => [1, 2, 4].map((dx) => plane(s, dx)))
  return { pass: rows.every((r) => r.pass), rows }
}

function dam(right: number) {
  const dx = 2.5,
    left = 2,
    t = 30,
    g = new Flow(400, 1, dx, { west: 'open', east: 'open' })
  g.n.fill(0)
  g.h.fill(left, 0, 200)
  g.h.fill(right, 200)
  runUntil(g, t)
  const cl = Math.sqrt(G * left)
  // Match momentum across the shock to the Riemann invariant of the fan.
  let lo = right,
    hi = left
  if (right > 0)
    for (let k = 0; k < 100; k++) {
      const mid = (lo + hi) / 2
      const fan = 2 * (cl - Math.sqrt(G * mid))
      const jump = (mid - right) * Math.sqrt((0.5 * G * (mid + right)) / (mid * right))
      if (fan > jump) lo = mid
      else hi = mid
    }
  const hm = (lo + hi) / 2,
    um = 2 * (cl - Math.sqrt(G * hm))
  const fanEnd = right ? um - Math.sqrt(G * hm) : 2 * cl
  const shock = right ? (hm * um) / (hm - right) : 2 * cl
  let error = 0
  for (let i = 0; i < 400; i++) {
    const speed = ((i + 0.5) * dx - 500) / t
    const exact =
      speed <= -cl
        ? left
        : speed <= fanEnd
          ? ((2 * cl - speed) / 3) ** 2 / G
          : speed <= shock
            ? hm
            : right
    error += Math.abs(g.h[i] - exact)
  }
  return error / 400 / left
}

function damBreak() {
  const wet = dam(0.5),
    dry = dam(0)
  return { pass: wet < 0.01 && dry < 0.01, wet, dry }
}

function symmetry() {
  const n = 48
  const a = urbanBed(n, n, 15),
    b = new Flow(n, n, 4)
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      b.z[i + j * n] = a.z[j + i * n]
      b.n[i + j * n] = a.n[j + i * n]
    }
  while (a.seconds < 1200) {
    const dt = Math.min(a.stableDt(), b.stableDt())
    a.step(dt, highRain)
    b.step(dt, highRain)
  }
  let error = 0
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) error = Math.max(error, Math.abs(a.h[i + j * n] - b.h[j + i * n]))
  return { pass: error < 1e-10, error }
}

const tests = {
  A1: lake,
  A2: closedBasin,
  A3a: () => uniform(0.001, 1, 0.03, 10, 0.01),
  A3b: () => uniform(0.05, 0.3, 0.016, 4, 0.15),
  A4: planes,
  A5: damBreak,
  A6: symmetry,
}
const results: Record<string, { pass: boolean }> = {}
for (const [key, run] of Object.entries(tests)) {
  if (process.argv[2] && !process.argv.slice(2).includes(key)) continue
  console.time(key)
  const result = run()
  results[key] = result
  console.log(key, result.pass ? 'PASS' : 'FAIL', JSON.stringify(result))
  console.timeEnd(key)
  if (!result.pass) process.exitCode = 1
}
if (!process.argv[2]) {
  mkdirSync('results', { recursive: true })
  writeFileSync('results/analytical.json', JSON.stringify(results, null, 2) + '\n')
}
