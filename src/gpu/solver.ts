import { openEdges } from '../model/flow.ts'
import type { Mesh } from '../model/hydrology.ts'
import parameters from '../model/parameters.json' with { type: 'json' }
import { stepShader, reduceShader, triangle, demandShader } from './shaders.ts'
import { Drainage } from '../model/drainage.ts'

type GL = WebGL2RenderingContext
function link(g: GL, fragment: string) {
  const p = g.createProgram()!
  for (const [type, code] of [
    [g.VERTEX_SHADER, triangle],
    [g.FRAGMENT_SHADER, fragment],
  ] as const) {
    const sh = g.createShader(type)!
    g.shaderSource(sh, code)
    g.compileShader(sh)
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS))
      throw new Error(g.getShaderInfoLog(sh) ?? 'Shader compile error')
    g.attachShader(p, sh)
    g.deleteShader(sh)
  }
  g.linkProgram(p)
  if (!g.getProgramParameter(p, g.LINK_STATUS))
    throw new Error(g.getProgramInfoLog(p) ?? 'Shader link error')
  return p
}
type Target = { fb: WebGLFramebuffer; tex: WebGLTexture[]; w: number; h: number }

export function createGPU(mesh: Mesh, canvas: OffscreenCanvas | HTMLCanvasElement) {
  if (mesh.candidate.level === 'L2') throw new Error('Surcharge requires the reference backend')
  const drainage = mesh.candidate.level === 'L1' ? new Drainage(mesh) : null
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    alpha: false,
  }) as GL | null
  if (!gl || !gl.getExtension('EXT_color_buffer_float'))
    throw new Error('Float render targets unavailable')
  const g = gl
  const { nx, ny, dx } = mesh
  const textures: WebGLTexture[] = [],
    targets: Target[] = []
  function texture(w: number, h: number, data: Float32Array | null = null, rg = false) {
    const t = g.createTexture()!
    g.bindTexture(g.TEXTURE_2D, t)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
    g.texImage2D(g.TEXTURE_2D, 0, rg ? g.RG32F : g.RGBA32F, w, h, 0, rg ? g.RG : g.RGBA, g.FLOAT, data)
    textures.push(t)
    return t
  }
  function target(w: number, h: number, channels = 1) {
    const fb = g.createFramebuffer()!
    g.bindFramebuffer(g.FRAMEBUFFER, fb)
    // The second attachment only holds maximum depth and accumulated
    // depth corrections. Wave speed is computed in the CFL reduction.
    const tex = Array.from({ length: channels }, (_, i) => texture(w, h, null, i === 1))
    tex.forEach((t, i) =>
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, t, 0),
    )
    g.drawBuffers(tex.map((_, i) => g.COLOR_ATTACHMENT0 + i))
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      throw new Error('Float framebuffer incomplete')
    const result = { fb, tex, w, h }
    targets.push(result)
    return result
  }
  function bind(slot: number, tex: WebGLTexture) {
    g.activeTexture(g.TEXTURE0 + slot)
    g.bindTexture(g.TEXTURE_2D, tex)
  }
  function draw(out: Target) {
    g.bindFramebuffer(g.FRAMEBUFFER, out.fb)
    g.viewport(0, 0, out.w, out.h)
    g.drawArrays(g.TRIANGLES, 0, 3)
  }
  const advance = link(
      g,
      drainage ? stepShader.replace('#version 300 es', '#version 300 es\n#define INLETS') : stepShader,
    ),
    reduce = link(g, reduceShader)
  const debug = g.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(g.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : g.RENDERER))
  let src = target(nx, ny, 2),
    dst = target(nx, ny, 2)
  const pyramid: Target[] = []
  let w = nx,
    h = ny
  do {
    w = Math.ceil(w / 4)
    h = Math.ceil(h / 4)
    pyramid.push(target(w, h))
  } while (w > 1 || h > 1)
  const buf = new Float32Array(nx * ny * 4)
  for (let c = 0; c < nx * ny; c++) {
    buf[4 * c] = mesh.z[c]
    buf[4 * c + 1] = mesh.n[c]
    buf[4 * c + 2] = mesh.cap[c]
    buf[4 * c + 3] = drainage ? 0 : mesh.drains[c]
  }
  const material = texture(nx, ny, buf)
  const stride = drainage ? 4 : 2
  for (let c = 0; c < nx * ny; c++) {
    buf[stride * c] = mesh.intake[c]
    buf[stride * c + 1] = mesh.release[c]
    if (drainage) {
      buf[stride * c + 2] = mesh.inlets[c]
      buf[stride * c + 3] = drainage.group[c]
    }
  }
  const rates = texture(nx, ny, buf, !drainage)
  const demand = drainage ? link(g, demandShader) : null
  let collect: ((dt: number, rain: number) => void) | null = null
  if (demand && drainage) {
    const width = 256,
      n = drainage.caps.length
    const groups = Array.from({ length: n }, () => [] as number[])
    for (const c of drainage.cells) groups[drainage.group[c]].push(c)
    const items = new Float32Array(width * Math.max(1, Math.ceil(drainage.cells.length / width)) * 4)
    const pointers = new Float32Array(n * 4)
    let off = 0
    for (let j = 0; j < n; j++) {
      pointers[4 * j] = off
      pointers[4 * j + 1] = groups[j].length
      pointers[4 * j + 2] = drainage.caps[j]
      for (const c of groups[j]) {
        items[4 * off] = c % nx
        items[4 * off + 1] = Math.floor(c / nx)
        off++
      }
    }
    const factors = target(n, 1)
    const ranges = texture(n, 1, pointers)
    const addresses = texture(width, items.length / 4 / width, items)
    g.useProgram(demand)
    const here = (name: string) => g.getUniformLocation(demand, name)
    g.uniform1i(here('state'), 0)
    g.uniform1i(here('material'), 2)
    g.uniform1i(here('rates'), 3)
    g.uniform1i(here('ranges'), 5)
    g.uniform1i(here('addresses'), 6)
    bind(5, ranges)
    bind(6, addresses)
    g.uniform1f(here('dx'), dx)
    g.uniform1f(here('clog'), drainage.clog)
    const ds = here('dt'),
      rs = here('rain')
    collect = (dt, rain) => {
      g.useProgram(demand)
      g.uniform1f(ds, dt)
      g.uniform1f(rs, rain)
      bind(0, src.tex[0])
      draw(factors)
      bind(4, factors.tex[0])
    }
  }
  g.disable(g.DITHER)
  g.disable(g.BLEND)
  g.useProgram(reduce)
  const first = g.getUniformLocation(reduce, 'fromState')
  g.uniform1i(g.getUniformLocation(reduce, 'image'), 0)
  g.useProgram(advance)
  const loc = (name: string) => g.getUniformLocation(advance, name)
  ;['state', 'history', 'material', 'rates'].forEach((name, slot) => g.uniform1i(loc(name), slot))
  g.uniform1f(loc('dx'), dx)
  if (drainage) {
    g.uniform1f(loc('clog'), drainage.clog)
    g.uniform1i(loc('factors'), 4)
  }
  g.uniform1f(loc('slope'), openEdges.slope)
  bind(2, material)
  bind(3, rates)
  const timestep = loc('dt'),
    forcing = loc('rain')
  const pixel = new Float32Array(4)
  function check() {
    const e = g.getError()
    if (e !== g.NO_ERROR || g.isContextLost()) throw new Error('WebGL error ' + e)
  }
  function read(attachment: number) {
    g.bindFramebuffer(g.FRAMEBUFFER, src.fb)
    g.readBuffer(g.COLOR_ATTACHMENT0 + attachment)
    g.readPixels(0, 0, nx, ny, g.RGBA, g.FLOAT, buf)
    check()
    return buf
  }
  function channel(attachment: number, component: number, inspect?: (rgba: Float32Array) => void) {
    const rgba = read(attachment)
    inspect?.(rgba)
    const data = new Float32Array(nx * ny)
    for (let c = 0; c < data.length; c++) data[c] = rgba[4 * c + component]
    return data
  }
  function stableDt() {
    g.useProgram(reduce)
    let prev = src.tex[0]
    for (const level of pyramid) {
      g.uniform1i(first, prev === src.tex[0] ? 1 : 0)
      bind(0, prev)
      draw(level)
      prev = level.tex[0]
    }
    g.readBuffer(g.COLOR_ATTACHMENT0)
    g.readPixels(0, 0, 1, 1, g.RGBA, g.FLOAT, pixel)
    check()
    return (
      dx * Math.min(parameters.maxStepPerMetre.value, parameters.cfl.value / Math.max(1e-9, pixel[1]))
    )
  }
  function step(dt: number, rain: number) {
    collect?.(dt, rain)
    g.useProgram(advance)
    g.uniform1f(timestep, dt)
    g.uniform1f(forcing, rain)
    bind(0, src.tex[0])
    bind(1, src.tex[1])
    draw(dst)
    const tmp = src
    src = dst
    dst = tmp
  }
  function dispose() {
    for (const t of textures) g.deleteTexture(t)
    for (const t of targets) g.deleteFramebuffer(t.fb)
    g.deleteProgram(advance)
    if (demand) g.deleteProgram(demand)
    g.deleteProgram(reduce)
  }
  check()
  return {
    renderer,
    step,
    stableDt,
    depth: (inspect?: (rgba: Float32Array) => void) => channel(0, 0, inspect),
    peak: () => channel(1, 0),
    clip: () => channel(1, 1),
    dispose,
  }
}
