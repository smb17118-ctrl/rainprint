import { Flow } from '../src/model/flow.ts'

// The C runtime used for the captured Windows run uses this 15-bit sequence.
// Deterministic even when tests run on other platforms.
export function urbanBed(nx = 96, ny = 96, blocks = 60) {
  const grid = new Flow(nx, ny, 4)
  let seed = 7
  function rand() {
    seed = (Math.imul(seed, 214013) + 2531011) >>> 0
    return (seed >>> 16) & 32767
  }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (i - nx / 2) / nx,
        y = (j - ny / 2) / ny
      grid.z[i + j * nx] = 20 * (x * x + y * y) + 0.02 * i + 0.3 * Math.sin(0.7 * i) * Math.cos(0.5 * j)
      grid.n[i + j * nx] = 0.02
    }
  for (let b = 0; b < blocks; b++) {
    const x = 4 + (rand() % (nx - 12)),
      y = 4 + (rand() % (ny - 12))
    const width = 2 + (rand() % 4),
      height = 2 + (rand() % 4)
    for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) grid.z[i + j * nx] += 6
  }
  return grid
}

export const highRain = 0.1 / 3600
export function runUntil(g: Flow, t: number, rain = 0) {
  while (g.seconds < t) g.advance(rain, t - g.seconds)
}
