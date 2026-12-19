import * as T from 'three'
import { changeKey } from './depth-change.ts'
import { brackets, type Frames } from '../model/frames.ts'
import type { Footprint, Grid } from '../model/site.ts'
import { elevation, type Painter, type MapAssets, type View } from './map.ts'

const tileMeters = 256
const vec = (rgb: number) => [16, 8, 0].map((i) => (((rgb >> i) & 255) / 255).toFixed(7)).join(',')
const vertex = `
  varying vec2 coord;
  varying vec3 world;
  varying vec2 viewport;
  varying vec3 shade;
  uniform vec2 span;
  uniform vec2 focus;
  uniform float blendTime,planTime,split;
  uniform bool hasPlan;
  uniform sampler2D lastFrame,currentFrame,planLast,planCurrent;
  attribute vec3 ink;
  float water(vec2 uv,float screenX){
    float h=mix(texture2D(lastFrame,uv).r,texture2D(currentFrame,uv).r,blendTime);
    if(hasPlan&&screenX>split) h=mix(texture2D(planLast,uv).r,texture2D(planCurrent,uv).r,planTime);
    return h*2.55;
  }
  void main(){
    coord=position.xz/span;
    #ifdef GROUND
      shade=vec3(0.);
    #else
      shade=ink;
    #endif
    vec3 p=position;
    vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
    viewport=clip.xy/clip.w;
    #ifdef GROUND
      p.y+=water(coord,viewport.x*.5+.5);
    #endif
    world=p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`
const fragment = `
  precision highp float;
  varying vec2 coord;
  varying vec2 viewport;
  varying vec3 world;
  varying vec3 shade;
  uniform sampler2D city,lastFrame,currentFrame,planLast,planCurrent,overlay;
  uniform bool hasPlan;
  uniform bool difference;
  uniform float blendTime,planTime,split,clock;
  vec3 differenceColor(float deltaCm,vec3 neutral){
 float magnitude=abs(deltaCm);
 if(magnitude+1e-5 < ${changeKey.thresholdCm}.0)return neutral;
 float t=clamp((magnitude-${changeKey.thresholdCm}.0)/${changeKey.fullCm - changeKey.thresholdCm}.0,0.,1.);
 return deltaCm<0.?mix(vec3(${vec(changeKey.less[0])}),vec3(${vec(changeKey.less[1])}),t):mix(vec3(${vec(changeKey.more[0])}),vec3(${vec(changeKey.more[1])}),t);
}
  uniform vec2 focus;
  uniform float scale;
  float hash(vec2 p){return fract(sin(dot(p,vec2(47.5,67.3)))*21093.7);}
  float wave(vec2 v){
    float a=sin(v.x*.67+v.y*.38+clock*.73);
    float b=sin(v.y*1.13-v.x*.41+clock*1.4+0.5*a);
    return 0.55*a+0.45*b;
  }
  void main(){
    vec2 edits=texture2D(overlay,coord).rg;
    float sceneX=viewport.x*.5+.5;
    vec3 col;
    #ifdef GROUND
      vec4 land=texture2D(city,coord);
      col=land.rgb;
      float h=(hasPlan&&sceneX>split?
          mix(texture2D(planLast,coord).r,texture2D(planCurrent,coord).r,planTime):
          mix(texture2D(lastFrame,coord).r,texture2D(currentFrame,coord).r,blendTime))*2.55;
      float w=wave(world.xz)*.6+wave(world.xz*2.95)*.24;
      float opacity=smoothstep(0.012,.057,h);
      vec3 wet=mix(vec3(.012,.23,.48),vec3(.025,.55,.94),smoothstep(.02,.22,h));
      wet=mix(wet,vec3(.17,.83,1.),smoothstep(.20,.68,h));
      wet=mix(wet,vec3(.64,.96,1.),smoothstep(.64,1.37,h));
      wet*=.96+.055*w+.025*hash(floor(world.xz*1.5));
      wet+=.045*smoothstep(.36,.63,w);
      wet*=mix(.72,1.,land.a);
      float edge=smoothstep(.025,.047,h)*(1.-smoothstep(.047,.088,h));
      wet+=edge*vec3(.015,.075,.108);
      col=mix(col,wet,opacity);
      if(difference){
        float existing=mix(texture2D(lastFrame,coord).r,texture2D(currentFrame,coord).r,blendTime)*2.55;
        vec3 neutral=mix(land.rgb*.79,vec3(.085,.157,.217),smoothstep(.012,.12,max(h,existing)));
        col=differenceColor((h-existing)*100.,neutral);
      }
      col+=vec3(.012,.017,.02)*hash(floor(world.xz*3.));
    #else
      col=shade;
      col+=.008*hash(floor(world.xz*1.6));
      // Reflected blue at flooded facades.
      float depth=texture2D(currentFrame,coord).r;
      col+=vec3(0.,.042,.09)*smoothstep(0.,.16,depth);
    #endif
    if(edits.r>0.)col=mix(col,vec3(1.,.55,.115),edits.r*.88);
    if(!difference&&edits.g>0.&&(!hasPlan||sceneX>split)) col=edits.g>.7?mix(col,vec3(.04,1.,.40),.94):mix(col,vec3(.22,.87,.66),.48);
    float r=length((world.xz-focus)*scale);
    float distanceFog=smoothstep(.18,.88,r);
    float upper=smoothstep(.28,1.15,viewport.y);
    col=mix(col,vec3(.047,.085,.121),.55*distanceFog+.24*upper);
    gl_FragColor=vec4(col,1.);
  }`

function cityTexture(grid: Grid) {
  const { nx, ny } = grid.site
  const rgba = new Uint8Array(nx * ny * 4)
  const color = [
    [46, 62, 70],
    [24, 33, 43],
    [23, 34, 46],
    [58, 70, 81],
    [38, 69, 63],
    [77, 82, 86],
  ]
  for (let j = 0, c = 0; j < ny; j++)
    for (let i = 0; i < nx; i++, c++) {
      const t = grid.cover[c]
      const [red, green, blue] = color[t]
      const west = grid.cover[c - 1],
        east = grid.cover[c + 1],
        north = grid.cover[c - nx],
        south = grid.cover[c + nx]
      const adjacent = west === 1 || east === 1 || north === 1 || south === 1
      const shadow = grid.cover[c - 1 - nx] === 1 ? 0.62 : grid.cover[c - 2 - 2 * nx] === 1 ? 0.79 : 1
      const exposure = shadow * (adjacent ? 0.82 : 1)
      const strip = t === 2 && grid.length[c] > 0 ? 3 : 0
      const edge = t === 3 && (west === 2 || east === 2 || north === 2 || south === 2) ? 12 : 0
      const noise = ((Math.imul(c, 16151) >>> 7) % 9) - 4
      const lit = strip + edge + noise
      rgba[c * 4] = (red + lit) * exposure
      rgba[c * 4 + 1] = (green + lit) * exposure
      rgba[c * 4 + 2] = (blue + lit) * exposure
      rgba[c * 4 + 3] = Math.floor(255 * exposure)
    }
  return texture(rgba, nx, ny)
}
function texture(
  data: Uint8Array,
  w: number,
  h: number,
  channel: T.PixelFormat = T.RGBAFormat,
  linear = true,
) {
  const tex = new T.DataTexture(data as Uint8Array<ArrayBuffer>, w, h, channel)
  tex.magFilter = tex.minFilter = linear ? T.LinearFilter : T.NearestFilter
  tex.generateMipmaps = false
  tex.unpackAlignment = 1
  tex.needsUpdate = true
  return tex
}
function terrainTile(grid: Grid, x: number, y: number, material: T.ShaderMaterial) {
  const { dx, nx, ny } = grid.site
  const cols = Math.min(tileMeters / dx, nx - x),
    rows = Math.min(tileMeters / dx, ny - y)
  const p = new Float32Array((cols + 1) * (rows + 1) * 3)
  const faces = new Uint16Array(rows * cols * 6)
  let v = 0,
    f = 0
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const xx = (x + i) * dx,
        yy = (y + j) * dx
      p[v++] = xx
      p[v++] =
        0.25 *
        (elevation(grid, xx - 1, yy - 1) +
          elevation(grid, xx + 1, yy - 1) +
          elevation(grid, xx - 1, yy + 1) +
          elevation(grid, xx + 1, yy + 1))
      p[v++] = yy
      if (i === cols || j === rows) continue
      const a = i + j * (cols + 1),
        d = a + cols + 1
      faces[f++] = a
      faces[f++] = d
      faces[f++] = a + 1
      faces[f++] = a + 1
      faces[f++] = d
      faces[f++] = d + 1
    }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(p, 3))
  geometry.setIndex(new T.BufferAttribute(faces, 1))
  return new T.Mesh(geometry, material)
}

function polygon(p: number[]) {
  const arr: T.Vector2[] = []
  for (let i = 0; i < p.length; i += 2) arr.push(new T.Vector2(p[i] / 4, p[i + 1] / 4))
  return arr
}
function extrude(buildings: Footprint[], material: T.ShaderMaterial) {
  const p: number[] = [],
    ink: number[] = [],
    triangles: number[] = []
  function point(q: T.Vector2, z: number, r: number, g: number, b: number) {
    p.push(q.x, z, q.y)
    ink.push(r, g, b)
  }
  for (const building of buildings) {
    const [, height, base, area, , ring, holes] = building
    const shell = polygon(ring),
      inner = holes.map(polygon)
    const top = base / 100 + height / 10
    const faces = T.ShapeUtils.triangulateShape(shell, inner)
    if (!faces.length) continue
    const first = p.length / 3
    const light = 0.66 + ((area * 37) % 29) / 330 + (height > 45 ? 0.02 : -0.09)
    for (const loop of [shell, ...inner])
      for (const q of loop) point(q, top, light, light + 0.047, light + 0.068)
    for (const t of faces) triangles.push(first + t[0], first + t[1], first + t[2])
    // Split vertices at the corners for flat, matte walls and directional light.
    for (const loop of [shell, ...inner]) {
      const sign = T.ShapeUtils.isClockWise(loop) ? -1 : 1
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          b = loop[(i + 1) % loop.length]
        const len = a.distanceTo(b)
        if (len === 0) continue
        const start = p.length / 3
        const diffuse = (sign * (0.92 * (a.y - b.y) + 0.39 * (b.x - a.x))) / len
        const v = 0.295 + 0.2 * diffuse + 0.09 * Math.max(0, diffuse)
        const floor = base / 100 - 2.5
        point(a, top, v, v + 0.062, v + 0.1)
        point(b, top, v, v + 0.062, v + 0.1)
        point(a, floor, v * 0.54, v * 0.54 + 0.052, v * 0.54 + 0.09)
        point(b, floor, v * 0.54, v * 0.54 + 0.052, v * 0.54 + 0.09)
        triangles.push(start, start + 1, start + 2, start + 2, start + 1, start + 3)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setAttribute('ink', new T.Float32BufferAttribute(ink, 3))
  geometry.setIndex(triangles)
  return new T.Mesh(geometry, material)
}

function framePair() {
  let frames: Frames | undefined
  let low: T.DataTexture, high: T.DataTexture
  let prevLow = -1,
    prevHigh = -1
  function update(f: Frames, t: number) {
    const { lo, hi, mix } = brackets(f, t)
    if (frames !== f) {
      low?.dispose()
      high?.dispose()
      frames = f
      low = texture(new Uint8Array(f.nx * f.ny), f.nx, f.ny, T.RedFormat)
      high = texture(new Uint8Array(f.nx * f.ny), f.nx, f.ny, T.RedFormat)
      prevLow = prevHigh = -1
    }
    const set = (tex: T.DataTexture, index: number) => {
      const n = f.nx * f.ny
      ;(tex.image.data as Uint8Array).set(f.values.subarray(n * index, n * (index + 1)))
      tex.needsUpdate = true
    }
    if (prevLow !== lo) set(low, lo)
    if (prevHigh !== hi) set(high, hi)
    prevLow = lo
    prevHigh = hi
    return { low, high, mix }
  }
  return {
    update,
    dispose() {
      low?.dispose()
      high?.dispose()
    },
  }
}

export function createScene(
  canvas: HTMLCanvasElement,
  assets: MapAssets,
  context: WebGL2RenderingContext,
): Painter {
  const { grid, buildings } = assets
  const { nx, ny, dx } = grid.site
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x091521)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 9000)
  const surface = cityTexture(grid)
  const overlays = new Uint8Array(nx * ny * 2)
  const overlay = texture(overlays, nx, ny, T.RGFormat, false)
  const uniforms = {
    city: { value: surface },
    overlay: { value: overlay },
    lastFrame: { value: surface },
    currentFrame: { value: surface },
    planLast: { value: surface },
    planCurrent: { value: surface },
    focus: { value: new T.Vector2() },
    span: { value: new T.Vector2(nx * dx, ny * dx) },
    scale: { value: 1 },
    clock: { value: 0 },
    blendTime: { value: 0 },
    planTime: { value: 0 },
    split: { value: 1 },
    hasPlan: { value: false },
    difference: { value: false },
  }
  const groundMat = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    defines: { GROUND: 1 },
    side: T.DoubleSide,
  })
  const blockMat = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    side: T.DoubleSide,
  })
  const tiles = new Map<number, Footprint[]>()
  for (const b of buildings) {
    const id = Math.floor(b[5][0] / (4 * tileMeters)) + 100 * Math.floor(b[5][1] / (4 * tileMeters))
    if (!tiles.has(id)) tiles.set(id, [])
    tiles.get(id)!.push(b)
  }
  const meshes = new Map<number, T.Group>()
  const before = framePair(),
    after = framePair()
  let revision = -1
  function setView(v: View) {
    const scale = v.scale
    camera.left = -v.cx / scale
    camera.right = (v.w - v.cx) / scale
    camera.top = v.cy / scale
    camera.bottom = -(v.h - v.cy) / scale
    const d = 4100
    camera.position.set(
      v.x + Math.sin(v.angle) * Math.cos(v.pitch) * d,
      v.base + Math.sin(v.pitch) * d,
      v.y + Math.cos(v.angle) * Math.cos(v.pitch) * d,
    )
    camera.lookAt(v.x, v.base, v.y)
    camera.updateProjectionMatrix()
    const r = tileMeters * 0.75 * scale + 60 * scale
    for (let j = 0; j < (ny * dx) / tileMeters; j++)
      for (let i = 0; i < (nx * dx) / tileMeters; i++) {
        const c = v.project((i + 0.5) * tileMeters, (j + 0.5) * tileMeters)
        const id = i + 100 * j
        const visible = c.x > -r && c.x < v.w + r && c.y > -r && c.y < v.h + r
        let group = meshes.get(id)
        if (!group && visible) {
          group = new T.Group()
          group.add(terrainTile(grid, (i * tileMeters) / dx, (j * tileMeters) / dx, groundMat))
          const parts = tiles.get(id)
          if (parts) group.add(extrude(parts, blockMat))
          scene.add(group)
          meshes.set(id, group)
        }
        if (group) group.visible = visible
      }
    uniforms.focus.value.set(v.x, v.y)
    uniforms.scale.value = 1 / v.zoom
  }
  return {
    resize(w, h) {
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      renderer.setSize(w, h, false)
    },
    render(v, l) {
      setView(v)
      const pair = before.update(l.frames, l.minute)
      const plan = l.after ? after.update(l.after, l.minute) : pair
      uniforms.clock.value = l.time
      uniforms.blendTime.value = pair.mix
      uniforms.planTime.value = plan.mix
      uniforms.lastFrame.value = pair.low
      uniforms.currentFrame.value = pair.high
      uniforms.planLast.value = plan.low
      uniforms.planCurrent.value = plan.high
      uniforms.hasPlan.value = !!l.after
      uniforms.difference.value = l.difference
      uniforms.split.value = l.difference ? -1 : l.split
      if (revision !== l.revision) {
        for (let i = 0; i < nx * ny; i++) {
          overlays[2 * i] = l.heat[i]
          overlays[2 * i + 1] = l.edits[i]
        }
        overlay.needsUpdate = true
        revision = l.revision
      }
      renderer.render(scene, camera)
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof T.Mesh) object.geometry.dispose()
      })
      groundMat.dispose()
      blockMat.dispose()
      surface.dispose()
      overlay.dispose()
      before.dispose()
      after.dispose()
      renderer.dispose()
    },
  }
}
