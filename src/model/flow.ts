/**
 * First-order finite volumes on a Cartesian mesh. Row 0 is north, positive v points
 * south. A face carries one signed discharge but two different momentum fluxes.
 * Port of the design-phase HLL solver in reference/rainprint_ref.c (Claude).
 */
import parameters from './parameters.json' with { type: 'json' }

export const G = parameters.gravity.value
export const DRY = parameters.dry.value
const HALF_G = 0.5 * G

export class Faces {
  mass: Float64Array
  tangent: Float64Array
  left: Float64Array
  right: Float64Array
  constructor(count: number) {
    this.mass = new Float64Array(count)
    this.tangent = new Float64Array(count)
    this.left = new Float64Array(count)
    this.right = new Float64Array(count)
  }
}

// Reconstruction uses bed differences instead of taking the difference of two
// absolute water levels. This keeps shallow films well resolved on high ground.
export function face(
  out: Faces,
  f: number,
  zL: number,
  hL: number,
  uL: number,
  vL: number,
  zR: number,
  hR: number,
  uR: number,
  vR: number,
) {
  if (hL <= DRY && hR <= DRY) {
    out.mass[f] = out.left[f] = out.right[f] = out.tangent[f] = 0
    return
  }
  // z* = min(max(zL,zR), wL, wR), dL = z* - zL, dR = z* - zR.
  const dz = zR - zL
  const dL = dz >= 0 ? Math.min(dz, hL) : Math.min(0, dz + hR)
  const dR = dz >= 0 ? Math.min(hL - dz, 0) : Math.min(-dz, hR)
  const l = Math.max(0, Math.min(hL - dL, hL))
  const r = Math.max(0, Math.min(hR - dR, hR))
  let mass = 0,
    mom = 0,
    tang = 0
  if (l > DRY || r > DRY) {
    const cl = Math.sqrt(G * l),
      cr = Math.sqrt(G * r)
    let sl: number, sr: number
    if (l <= DRY) {
      sl = uR - 2 * cr
      sr = uR + cr
    } else if (r <= DRY) {
      sl = uL - cl
      sr = uL + 2 * cl
    } else {
      sl = Math.min(uL - cl, uR - cr)
      sr = Math.max(uL + cl, uR + cr)
    }
    const ql = l * uL,
      qr = r * uR
    const ml = ql * uL + HALF_G * l * l,
      mr = qr * uR + HALF_G * r * r
    if (sl >= 0) {
      mass = ql
      mom = ml
      tang = ql * vL
    } else if (sr <= 0) {
      mass = qr
      mom = mr
      tang = qr * vR
    } else {
      const id = 1 / (sr - sl),
        prod = sl * sr
      mass = (sr * ql - sl * qr + prod * (r - l)) * id
      mom = (sr * ml - sl * mr + prod * (qr - ql)) * id
      tang = (sr * ql * vL - sl * qr * vR + prod * (r * vR - l * vL)) * id
    }
  }
  out.mass[f] = mass
  out.tangent[f] = tang
  out.left[f] = mom + HALF_G * (l + hL) * dL
  out.right[f] = mom + HALF_G * (hR + r) * dR
}

type Edge = 'wall' | 'open' | 'inflow'
export type Boundary = {
  west: Edge
  east: Exclude<Edge, 'inflow'>
  north: Exclude<Edge, 'inflow'>
  south: Exclude<Edge, 'inflow'>
  slope: number
  qin: number
}
export const openEdges: Boundary = {
  west: 'open',
  east: 'open',
  north: 'open',
  south: 'open',
  slope: parameters.outwardSlope.value,
  qin: 0,
}

export type LossModel = {
  // Called after rainfall, before reconstruction. Adjust momentum with mass.
  remove(flow: Flow, dt: number): void
}
export interface FluxObserver {
  // h is the actual depth from which the fluxes are drawn.
  transport(flow: Flow, dt: number): void
}

function ghost(
  faces: Faces,
  f: number,
  side: Edge,
  minus: boolean,
  drop: number,
  z: number,
  h: number,
  u: number,
  v: number,
  qin: number,
) {
  if (side === 'inflow') {
    faces.mass[f] = qin
    faces.left[f] = faces.right[f] = (h > DRY ? (qin * qin) / h : 0) + HALF_G * h * h
    faces.tangent[f] = 0
  } else if (side === 'wall') {
    // A reflecting ghost has opposite normal velocity.
    if (minus) face(faces, f, z, h, -u, v, z, h, u, v)
    else face(faces, f, z, h, u, v, z, h, -u, v)
  } else {
    if (minus) face(faces, f, z - drop, h, u, v, z, h, u, v)
    else face(faces, f, z, h, u, v, z - drop, h, u, v)
    // No prescribed external reservoir. Do not import water from a ghost.
    if (minus ? faces.mass[f] > 0 : faces.mass[f] < 0) {
      faces.mass[f] = 0
      faces.tangent[f] = 0
    }
  }
}

export class Flow {
  readonly nx: number
  readonly ny: number
  readonly dx: number
  readonly size: number
  readonly z: Float64Array
  readonly n: Float64Array
  readonly h: Float64Array
  readonly hu: Float64Array
  readonly hv: Float64Array
  readonly peak: Float64Array
  readonly fx: Faces
  readonly fy: Faces
  readonly bc: Boundary
  private u: Float64Array
  private v: Float64Array
  losses?: LossModel
  observer?: FluxObserver
  seconds = 0
  steps = 0
  clip = 0
  outflow = 0
  rainVolume = 0
  eastRate = 0
  waveSpeed = 0
  constructor(nx: number, ny: number, dx: number, bc: Partial<Boundary> = {}) {
    if (
      !Number.isInteger(nx) ||
      !Number.isInteger(ny) ||
      nx < 1 ||
      ny < 1 ||
      !(dx > 0) ||
      !Number.isFinite(dx)
    )
      throw new Error('Invalid grid')
    this.nx = nx
    this.ny = ny
    this.dx = dx
    const size = (this.size = nx * ny)
    this.z = new Float64Array(size)
    this.n = new Float64Array(size).fill(parameters.defaultManning.value)
    this.h = new Float64Array(size)
    this.hu = new Float64Array(size)
    this.hv = new Float64Array(size)
    this.peak = new Float64Array(size)
    this.u = new Float64Array(size)
    this.v = new Float64Array(size)
    this.fx = new Faces((nx + 1) * ny)
    this.fy = new Faces(nx * (ny + 1))
    this.bc = { west: 'wall', east: 'wall', north: 'wall', south: 'wall', slope: 0, qin: 0, ...bc }
  }

  volume() {
    let total = 0
    for (let c = 0; c < this.size; c++) total += this.h[c]
    return total * this.dx * this.dx
  }

  /** Re-evaluate after injecting a nonzero initial condition. */
  resetSpeed() {
    let speed = 0
    for (let c = 0; c < this.size; c++) {
      const h = this.h[c]
      if (h > DRY)
        speed = Math.max(
          speed,
          Math.max(Math.abs(this.hu[c]), Math.abs(this.hv[c])) / h + Math.sqrt(G * h),
        )
    }
    this.waveSpeed = speed
  }
  stableDt() {
    if (this.steps === 0) this.resetSpeed()
    return (
      this.dx *
      Math.min(parameters.maxStepPerMetre.value, parameters.cfl.value / Math.max(1e-9, this.waveSpeed))
    )
  }
  advance(rain: number, remaining = Infinity) {
    const dt = Math.min(this.stableDt(), remaining)
    this.step(dt, rain)
    return dt
  }

  private faces() {
    const { nx, ny, z, h, u, v, fx, fy, bc } = this
    const drop = this.dx * bc.slope
    for (let j = 0; j < ny; j++) {
      let c = j * nx
      let f = c + j
      ghost(fx, f, bc.west, true, drop, z[c], h[c], u[c], v[c], bc.qin)
      for (let i = 1; i < nx; i++, c++) {
        face(fx, ++f, z[c], h[c], u[c], v[c], z[c + 1], h[c + 1], u[c + 1], v[c + 1])
      }
      ghost(fx, f + 1, bc.east, false, drop, z[c], h[c], u[c], v[c], 0)
    }
    for (let i = 0; i < nx; i++) {
      ghost(fy, i, bc.north, true, drop, z[i], h[i], v[i], u[i], 0)
      const c = this.size - nx + i
      ghost(fy, c + nx, bc.south, false, drop, z[c], h[c], v[c], u[c], 0)
    }
    for (let c = nx; c < this.size; c++) {
      const a = c - nx
      face(fy, c, z[a], h[a], v[a], u[a], z[c], h[c], v[c], u[c])
    }
  }

  step(dt: number, rain: number) {
    if (!(dt > 0) || !(rain >= 0) || !Number.isFinite(dt + rain))
      throw new Error('Invalid time step or rainfall')
    const { nx, ny, h, hu, hv, dx, fx, fy, n, peak, u, v, size } = this
    const added = dt * rain,
      area = dx * dx
    if (added > 0) {
      this.rainVolume += added * size * area
      for (let c = 0; c < size; c++) h[c] += added
    }
    this.losses?.remove(this, dt)
    for (let c = 0; c < size; c++) {
      const ih = h[c] > DRY ? 1 / h[c] : 0
      u[c] = hu[c] * ih
      v[c] = hv[c] * ih
    }
    this.faces()
    this.observer?.transport(this, dt)
    let east = 0,
      other = 0
    for (let j = 0; j < ny; j++) {
      const w = j * (nx + 1)
      east += fx.mass[w + nx]
      other -= fx.mass[w]
    }
    for (let i = 0; i < nx; i++) other += fy.mass[i + size] - fy.mass[i]
    this.eastRate = east * dx
    this.outflow += (east + other) * dx * dt

    const k = dt / dx
    let speed = 0
    for (let j = 0, c = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, c++) {
        const w = c + j,
          e = w + 1,
          s = c + nx
        let depth = h[c] - k * (fx.mass[e] - fx.mass[w] + fy.mass[s] - fy.mass[c])
        if (depth < 0) {
          this.clip -= depth * area
          depth = 0
        }
        h[c] = depth
        peak[c] = Math.max(peak[c], depth)
        if (depth > DRY) {
          const px = hu[c] - k * (fx.left[e] - fx.right[w] + fy.tangent[s] - fy.tangent[c])
          const py = hv[c] - k * (fy.left[s] - fy.right[c] + fx.tangent[e] - fx.tangent[w])
          // Semi-implicit Manning, h^(7/3) = h² cbrt(h).
          const d =
            1 +
            (dt * G * n[c] * n[c] * Math.sqrt(px * px + py * py)) / (depth * depth * Math.cbrt(depth))
          hu[c] = px / d
          hv[c] = py / d
          speed = Math.max(
            speed,
            Math.max(Math.abs(hu[c]), Math.abs(hv[c])) / depth + Math.sqrt(G * depth),
          )
        } else {
          if (!Number.isFinite(depth)) throw new Error('Non-finite depth at cell ' + c)
          hu[c] = 0
          hv[c] = 0
        }
      }
    }
    if (!Number.isFinite(speed)) throw new Error('Non-finite speed')
    this.waveSpeed = speed
    this.steps++
    this.seconds += dt
  }
}
