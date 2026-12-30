import * as THREE from 'three'
import { C, TEAM, WEAPONS } from './config.ts'
import { SUB, clamp, lerp, rng, smooth, type Box, type Break, type House, type Terrain, type V3 } from './terrain.ts'
import { angDiff, eyeH, type Drone, type Ev, type Soldier, type World } from './sim.ts'
import { armed } from './bikes.ts'
import { bev, bikeRig, truckRig, box, cyl, droneRig, hand, itemGeos, leafMat, leafyGeos, limb, mat, merge, part, soldierRig, treeGeos, type BikeRig, type DroneRig, type Rig } from './models.ts'
import { WET, detailed, groundMat, textures } from './textures.ts'
import { QUALITY, type Quality } from './post.ts'

const FOG = 0xc3beae
const col = (h: number) => new THREE.Color(h)
/** A napszakok fényei, a config.ts DAY listájával azonos sorrendben. */
type Light = { dir: THREE.Vector3; sun: THREE.Color; si: number; sky: THREE.Color; gnd: THREE.Color; hi: number; fog: THREE.Color; far: number; zen: THREE.Color; cloud: THREE.Color; glow: THREE.Color; star: number }
const L = (d: number[], sun: number, si: number, sky: number, gnd: number, hi: number, fog: number, far: number, zen: number, cloud: number, glow: number, star = 0): Light =>
  ({ dir: new THREE.Vector3(...d).normalize(), sun: col(sun), si, sky: col(sky), gnd: col(gnd), hi, fog: col(fog), far, zen: col(zen), cloud: col(cloud), glow: col(glow), star })
const LIGHT = [
  L([0.62, 0.3, 0.35], 0xffe0b4, 3.4, 0xd5dcdf, 0x8a7850, 2.7, 0xc8c2b4, 520, 0x8fa3b0, 0xdedad2, 0xffb070),
  L([0.25, 0.9, 0.2], 0xfff6e2, 4.1, 0xdbe6ee, 0x95875c, 3, 0xc3ccd0, 660, 0x6d9ac0, 0xf0f0ec, 0xfff0d0),
  L([-0.5, 0.55, 0.3], 0xffedc8, 3.9, 0xd8dfe2, 0x95845a, 2.8, 0xc9c6b6, 640, 0x7a9cb8, 0xe8e4da, 0xffdc9c),
  L([-0.8, 0.17, 0.25], 0xff9a55, 3.5, 0xc7a9a6, 0x7a5a46, 2, 0xd39a78, 520, 0x5e6590, 0xf0a184, 0xff7a35),
  L([-0.25, 0.55, -0.6], 0xa9c2ee, 1.9, 0x7088b0, 0x3a4152, 2.1, 0x26324a, 360, 0x121c30, 0x2c384c, 0x8fa8d8, 1),
]
const hotMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
const P = { dry: col(0xa1916a), green: col(0x76744f), wood: col(0x4a4429), marsh: col(0x4b4a31), mud: col(0x5a4735), dark: col(0x382c23), rock: col(0x7a7361) }

/** Lágy, színes részecskék (füst, tűz, föld). */
class Particles {
  N = 1400
  pos = new Float32Array(this.N * 3); col = new Float32Array(this.N * 4); size = new Float32Array(this.N)
  d: { v: V3; life: number; max: number; s0: number; s1: number; g: number; c: THREE.Color; a: number }[] = []
  i = 0; pts: THREE.Points; geo = new THREE.BufferGeometry(); mat: THREE.ShaderMaterial
  constructor() {
    for (let i = 0; i < this.N; i++) this.d.push({ v: { x: 0, y: 0, z: 0 }, life: 0, max: 1, s0: 0, s1: 0, g: 0, c: new THREE.Color(), a: 0 })
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { h: { value: 800 }, fog: { value: col(FOG) }, tR: { value: textures().relief } },
      vertexShader: 'attribute vec4 aCol;attribute float aSize;varying vec4 vC;varying float vF;varying vec2 vS;uniform float h;void main(){vC=aCol;vS=vec2(float(gl_VertexID%97)*.37,float(gl_VertexID%61)*.53);vec4 p=modelViewMatrix*vec4(position,1.);vF=smoothstep(150.,620.,-p.z);gl_Position=projectionMatrix*p;gl_PointSize=min(600.,aSize*h*projectionMatrix[1][1]*.5/max(.1,-p.z));}',
      fragmentShader: `varying vec4 vC;varying float vF;varying vec2 vS;uniform vec3 fog;uniform sampler2DArray tR;
        void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.,A=vS.x*7.;vec2 k=mat2(cos(A),-sin(A),sin(A),cos(A))*q;float n=texture(tR,vec3(k*.16+vS,1.)).a*.35+texture(tR,vec3(k*.3+vS.yx,9.)).a*.65;
        float d=r+(.5-n)*.95,a=vC.a*smoothstep(1.,.3,d)*smoothstep(1.,.8,r);if(a<.004)discard;float fire=smoothstep(.45,.8,vC.r-vC.b);
        vec3 c=vC.rgb*mix(.62+.6*smoothstep(.35,-.4,q.y+(n-.5)*.7),1.4+9.*(1.-r)*(1.-r),fire);gl_FragColor=vec4(mix(c,fog,vF*(1.-fire)),a);\n#include <colorspace_fragment>\n}`,
    })
    this.pts = new THREE.Points(this.geo, this.mat); this.pts.frustumCulled = false
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c: number, a = 1, g = 0) {
    const i = this.i = (this.i + 1) % this.N, d = this.d[i]
    this.pos.set([x, y, z], i * 3); d.v.x = vx; d.v.y = vy; d.v.z = vz; d.life = d.max = life; d.s0 = s0; d.s1 = s1; d.c.set(c); d.a = a; d.g = g
  }
  update(dt: number) {
    for (let i = 0; i < this.N; i++) {
      const d = this.d[i]
      if (d.life <= 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; continue }
      d.life -= dt; d.v.y -= d.g * dt
      const k = 1 - Math.max(0, d.life / d.max), drag = 1 - Math.min(1, dt * (d.g ? 0.2 : 1.6))
      d.v.x *= drag; d.v.z *= drag; if (!d.g) d.v.y *= drag
      this.pos[i * 3] += d.v.x * dt; this.pos[i * 3 + 1] += d.v.y * dt; this.pos[i * 3 + 2] += d.v.z * dt
      this.size[i] = lerp(d.s0, d.s1, Math.sqrt(k)); this.col.set([d.c.r, d.c.g, d.c.b, d.a * (1 - k) * Math.min(1, k * 12 + 0.3)], i * 4)
    }
    for (const n of ['position', 'aCol', 'aSize']) this.geo.attributes[n].needsUpdate = true
  }
}

/** Egy talajdarab mérete cellákban. */
const CHUNK = 26
/** Eddig látszik fű (m). */
const GRASS = 46
export class View {
  w: World
  scene = new THREE.Scene()
  cam = new THREE.PerspectiveCamera(75, 1, 0.07, 1400)
  fx = new Particles()
  shake = 0
  thermal = false
  private rest = false
  private hemi = new THREE.HemisphereLight()
  private sun = new THREE.DirectionalLight(0xffe0b4, 3.6)
  private sky: THREE.Mesh
  private rigs: Rig[] = []
  private drones = new Map<number, DroneRig>()
  private flags: { cloth: THREE.Mesh; ring: THREE.Mesh }[] = []
  private trees: { m: THREE.InstancedMesh; near: THREE.InstancedMesh; x: number; z: number }[] = []
  private q: Quality = 2; private leafM = leafMat({ value: 0 })
  private grass: THREE.InstancedMesh; private grassAt = { x: 1e9, z: 1e9 }
  private time = { value: 0 }
  private smokes: V3[] = []; private smokeT = 0
  private tracers: { m: THREE.Mesh; life: number }[] = []; private ti = 0
  private flash = new THREE.PointLight(0xffb060, 0, 60, 1.6)
  private items = itemGeos(); private held!: THREE.Mesh; private heldArms: THREE.Mesh[] = []; private swing = 0; private nades = new Map<number, THREE.Mesh>()
  private gun = new THREE.Group(); private muzzle: THREE.Mesh; private kick = 0; private bobT = 0
  private eyeY = 1.65; private ads = 0
  private pop: Float32Array

  constructor(w: World, q: Quality = 2) {
    this.w = w; this.q = q; this.leafM = leafMat(this.time)
    const s = this.scene, T = w.terrain
    s.fog = new THREE.Fog(FOG, 60, 620)
    s.add(this.rain, this.hemi, this.sun, this.sun.target, this.flash, this.fx.pts)
    Object.assign(this.sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 320 })
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2.2
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 14), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: new THREE.Vector3(0.62, 0.3, 0.35).normalize() }, fog: { value: col(FOG) }, zen: { value: col(0) }, cloud: { value: col(0) }, glow: { value: col(0) }, star: { value: 0 } },
      vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;uniform vec3 sun;uniform vec3 fog;uniform vec3 zen;uniform vec3 cloud;uniform vec3 glow;uniform float star;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(fog,zen,smoothstep(.02,.6,y));vec2 p=v.xz/(y+.12)*1.4;float q=n(p)*.5+n(p*2.3)*.3+n(p*5.1)*.2;
        vec3 sg=floor(v*170.);float st=step(.9972,h(sg.xy+sg.z*17.))*star*smoothstep(.05,.3,y);c+=st*vec3(.75,.8,.9)*(1.-smoothstep(.4,.6,q));c=mix(c,cloud,smoothstep(.42,.75,q)*smoothstep(.02,.22,y)*.75);float g=max(dot(v,sun),0.);c+=glow*(pow(g,6.)*.22*(1.-star*.8)+pow(g,90.)*.6+star*smoothstep(.9993,.9997,g));gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}`,
    }))
    this.sky.frustumCulled = false; s.add(this.sky)
    this.scene.add(this.bits, this.stumps); this.ground(T); this.water(); this.forest(T); this.props(T)
    this.grass = this.makeGrass(); this.setQuality(q)
    for (const q of w.soldiers) this.rigs.push(this.newRig(q))
    this.pop = new Float32Array(w.soldiers.length)
    for (const b of w.bikes.list) { const r = (b.truck ? truckRig : bikeRig)(); this.scene.add(r.root); this.bikes.push(r); this.tip.push(b.down ? 1 : 0) }
    for (const f of w.flags) this.flags.push(this.flag(f.pos))
    const tg = new THREE.BoxGeometry(0.035, 0.035, 1).translate(0, 0, 0.5), tm = new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false })
    for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(tg, tm); m.visible = false; m.frustumCulled = false; s.add(m); this.tracers.push({ m, life: 0 }) }
    // kézben tartott géppuska
    const g = this.held = new THREE.Mesh(this.items[3]!, mat), sleeve = w.soldiers[0] ? 0x5e604f : 0
    const arms = new THREE.Mesh(merge([hand(0, -0.1, 0.155, 1), hand(-0.02, -0.155, -0.07, -1, -0.5), limb([0.035, -0.1, 0.19], [0.13, -0.27, 0.5], 0.043, 0.06, sleeve, 12), limb([-0.06, -0.175, -0.04], [-0.26, -0.36, 0.42], 0.043, 0.062, sleeve, 12), limb([0.036, -0.102, 0.195], [0.045, -0.118, 0.225], 0.047, 0.049, 0x2c2a24, 12), limb([-0.066, -0.18, -0.025], [-0.08, -0.193, 0.007], 0.047, 0.049, 0x2c2a24, 12)]), mat)
    this.muzzle = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 }))
    this.muzzle.position.set(0, 0.02, -0.95); this.muzzle.visible = false
    const fist = new THREE.Mesh(merge([hand(0, -0.045, 0.035, 1), limb([0.03, -0.05, 0.07], [0.12, -0.25, 0.5], 0.04, 0.058, sleeve, 12), limb([0.031, -0.053, 0.078], [0.038, -0.068, 0.108], 0.044, 0.046, 0x2c2a24, 12)]), mat)
    this.heldArms = [arms, fist]
    this.gun.add(g, arms, fist, this.muzzle); this.cam.add(this.gun); s.add(this.cam)
  }

  /** Külső nézet járművön (V); célzáskor visszavált. */
  tps = false; private out = false
  private bikes: BikeRig[] = []; private tip: number[] = []; private dust = 0
  private updateBikes(dt: number) {
    const w = this.w, T = w.terrain, cam = this.cam.position
    w.bikes.list.forEach((b, i) => {
      let r = this.bikes[i]
      if (r.burnt === b.alive) { this.scene.remove(r.root); r = this.bikes[i] = (b.truck ? truckRig : bikeRig)(!b.alive); this.scene.add(r.root); if (b.alive) this.tip[i] = 0 }
      const l = Math.hypot(b.pos.x - cam.x, b.pos.z - cam.z); r.root.visible = l < 480; if (!r.root.visible) return
      if (b.truck) {
        r.root.position.set(b.pos.x, b.pos.y - (b.alive ? 0 : 0.14), b.pos.z); r.root.rotation.set(b.pitch, b.yaw, 0, 'YXZ'); r.lean.rotation.z = b.lean
        for (const q of r.wheels) q.rotation.x = -b.dist / 0.41
        for (const q of r.steer!) q.rotation.y = -b.steer * 0.5
        r.fork.rotation.z = b.steer * 1.6
      } else {
      this.tip[i] = lerp(this.tip[i], b.down ? 1 : 0, Math.min(1, dt * 7)); const k = this.tip[i], idle = !b.driver && !b.rider && !b.speed && !b.down
      r.root.position.set(b.pos.x, b.pos.y + k * 0.1, b.pos.z); r.root.rotation.set(b.pitch, b.yaw, 0, 'YXZ')
      r.lean.rotation.z = lerp(idle ? 0.16 : b.lean, 1.42, k); r.fork.rotation.y = -b.steer * 0.45 * (1 - k) * lerp(1, 0.35, Math.min(1, Math.abs(b.speed) / 14)) + (idle ? 0.35 : k * 0.5)
      for (const q of r.wheels) q.rotation.x = -b.dist / 0.34
      }
      const v = Math.abs(b.speed)
      if (v > 5 && l < 260 && b.ground && w.day.rain < 0.4 && Math.random() < dt * v * (b.truck ? 2 : 1.1)) this.fx.add(b.pos.x + Math.sin(b.yaw) * 0.9, b.pos.y + 0.2, b.pos.z + Math.cos(b.yaw) * 0.9, (Math.random() - 0.5) * 1.5, 0.9, (Math.random() - 0.5) * 1.5, 1.8, 0.4, 2.4, 0xa3937a, T.roadGap(b.pos.x, b.pos.z) < 4 ? 0.4 : 0.2)
      if (!b.alive && l < 300 && Math.random() < dt * 9) this.fx.add(b.pos.x, b.pos.y + 0.5, b.pos.z, 0.5, 1.8, 0.2, 3, 0.4, 2.6, 0x2a2623, 0.5)
    })
  }

  private newRig(q: Soldier) { const r = soldierRig(q.team, q.role === 'op'); r.root.userData.role = q.role; this.scene.add(r.root); return r }

  private ground(T: Terrain) {
    const { nx, nz, cell, x0, z0 } = T, R = rng(7), c = new THREE.Color(), CH = CHUNK
    const n = new THREE.Vector3(), colors = new Float32Array(nx * nz * 3), normals = new Float32Array(nx * nz * 3), weights = new Float32Array(nx * nz * 3)
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, h = (a: number, b: number) => T.h[clamp(b, 0, nz - 1) * nx + clamp(a, 0, nx - 1)]
      n.set(h(i - 1, j) - h(i + 1, j), cell * 2, h(i, j - 1) - h(i, j + 1)).normalize(); normals.set([n.x, n.y, n.z], k * 3)
      const x = x0 + i * cell, z = z0 + j * cell
      c.copy(P.dry).lerp(P.green, smooth(-0.35, 0.45, T.noise(x / 45, z / 45, 70) + T.noise(x / 13, z / 13, 71) * 0.35))
      c.lerp(P.rock, smooth(0.93, 0.8, n.y) * 0.8); c.lerp(P.wood, T.forest[k] * 0.85); c.lerp(P.marsh, T.marsh[k])
      c.lerp(P.mud, clamp(T.dirt[k] * 1.1, 0, 1)); c.lerp(P.dark, smooth(0.6, 1, T.dirt[k]) * 0.55)
      c.multiplyScalar(0.95 + R() * 0.1); colors.set([c.r, c.g, c.b], k * 3); weights.set([clamp(Math.max(T.dirt[k] * 1.1, smooth(0.93, 0.8, n.y)), 0, 1), T.forest[k], T.marsh[k]], k * 3)
    }
    this.gn = normals; this.gc = colors; this.gw = weights
    const m = groundMat()
    for (let J = 0; J < nz - 1; J += CH) for (let I = 0; I < nx - 1; I += CH) {
      const w = Math.min(CH, nx - 1 - I), d = Math.min(CH, nz - 1 - J), pos: number[] = [], nor: number[] = [], co: number[] = [], wt: number[] = [], rd: number[] = [], idx: number[] = [], at = new Map<number, number>()
      for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) {
        const k = (J + j) * nx + I + i, x = x0 + (I + i) * cell, z = z0 + (J + j) * cell
        pos.push(x, T.h[k], z); nor.push(normals[k * 3], normals[k * 3 + 1], normals[k * 3 + 2]); co.push(colors[k * 3], colors[k * 3 + 1], colors[k * 3 + 2]); wt.push(weights[k * 3], weights[k * 3 + 1], weights[k * 3 + 2]); rd.push(...this.lane(k))
        if (i < w && j < d) { const a = j * (w + 1) + i, b = a + 1, c2 = a + w + 1; at.set(k, idx.length); idx.push(a, c2, b, b, c2, c2 + 1) }
      }
      const q = new THREE.BufferGeometry()
      q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); q.setAttribute('aW', new THREE.Float32BufferAttribute(wt, 3)); q.setAttribute('aR', new THREE.Float32BufferAttribute(rd, 2)); q.setIndex(idx)
      const mesh = new THREE.Mesh(q, m); mesh.receiveShadow = true; this.scene.add(mesh); this.land.push({ mesh, at, cells: new Set(), fine: null })
    }
  }
  private water() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1100, 2000).rotateX(-Math.PI / 2), this.waterMat())
    m.position.y = -0.12; this.scene.add(m)
  }
  private waterMat() {
    const m = new THREE.MeshStandardMaterial({ color: 0x2b3029, roughness: 0.12, transparent: true, opacity: 0.8 })
    m.onBeforeCompile = s => {
      s.uniforms.uT = this.time; s.uniforms.uS = this.skyTone; s.uniforms.tR = { value: textures().relief }
      s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;')
      s.fragmentShader = 'varying vec3 vP;uniform float uT;uniform vec3 uS;uniform sampler2DArray tR;uniform mat3 normalMatrix;\n' + s.fragmentShader
        .replace('#include <normal_fragment_maps>', 'vec2 wn=texture(tR,vec3(vP.xz/5.+vec2(uT*.02,uT*.013),1.)).rg+texture(tR,vec3(vP.zx/3.1-vec2(uT*.017,-uT*.024),9.)).rg-1.;normal=normalize(normal+normalMatrix*vec3(wn.x,0.,wn.y)*.22);')
        .replace('#include <opaque_fragment>', 'float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);outgoingLight=mix(outgoingLight,uS,fr*.8+.06);diffuseColor.a=mix(.7,.97,fr);\n#include <opaque_fragment>')
    }
    return m
  }
  private skyTone = { value: new THREE.Color() }
  private forest(T: Terrain) {
    const geos = treeGeos(), fine = leafyGeos(), S = 40, cells = new Map<string, number[]>(), o = new THREE.Object3D(), c = new THREE.Color(), R = rng(3)
    T.trees.forEach((t, i) => { const k = `${t.kind},${Math.floor(t.x / S)},${Math.floor(t.z / S)}`; const a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]) })
    const tm = detailed(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    for (const [k, ids] of cells) {
      const [kind, i, j] = k.split(',').map(Number), m = new THREE.InstancedMesh(geos[kind], tm, ids.length)
      ids.forEach((id, n) => {
        const t = T.trees[id]; o.position.set(t.x, t.y, t.z); o.rotation.set((R() - 0.5) * 0.06, t.rot, (R() - 0.5) * 0.06); o.scale.set(t.h * (0.9 + R() * 0.25), t.h, t.h * (0.9 + R() * 0.25)); o.updateMatrix(); m.setMatrixAt(n, o.matrix); this.where[id] = { m, n }
        const v = 0.8 + R() * 0.4, w = (R() - 0.5) * 0.22; m.setColorAt(n, c.setRGB(v * (1 + w), v, v * (1 - w * 0.5)))
      })
      const near = new THREE.InstancedMesh(fine[kind], this.leafM, ids.length); near.instanceMatrix = m.instanceMatrix; near.instanceColor = m.instanceColor; near.castShadow = near.receiveShadow = true; near.visible = false
      m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); m.boundingSphere!.radius += 14; near.boundingSphere = m.boundingSphere; this.scene.add(m, near); this.trees.push({ m, near, x: (i + 0.5) * S, z: (j + 0.5) * S })
    }
  }
  private props(T: Terrain) {
    const g: THREE.BufferGeometry[] = [], R = rng(11)
    let at = 0, seen = 0
    const own = (src: string, geos: THREE.BufferGeometry[]) => { g.push(...geos); const from = this.count(g, seen, at), to = this.count(g, g.length); this.spans.set(src, [from, to - from]); seen = g.length; at = to }
    for (const b of T.boxes) {
      if (b.kind === 'wall') for (let i = 0; i < 4; i++) { const w = b.hw * 2, d = b.hd * 2; g.push(box(0.4 + R() * 0.5, 0.3, 0.4 + R() * 0.5, 0x75604f, b.x + (R() - 0.5) * (w + 2), T.height(b.x, b.z) + 0.1, b.z + (R() - 0.5) * (d + 2), R(), R() * 3)) }
      at = this.count(g, g.length); seen = g.length
      own(b.src!, this.boxGeos(b))
      if (b.kind === 'wreck' && R() < 0.45) this.smokes.push({ x: b.x, y: b.y1 + 0.3, z: b.z })
    }
    T.houses.forEach((H, i) => { at = this.count(g, g.length); seen = g.length; own('h' + i, this.houseGeos(H, i)) })
    for (const p of T.posts) { // drónkezelői állás álcahálóval és antennával
      const net = new THREE.PlaneGeometry(9, 8, 6, 5).rotateX(-Math.PI / 2), a = net.attributes.position
      for (let i = 0; i < a.count; i++) a.setY(i, 2.5 - Math.hypot(a.getX(i), a.getZ(i)) * 0.16 + (R() - 0.5) * 0.25)
      const s = p.team ? 1 : -1
      g.push(part(net, 0x55603c, p.x, p.y, p.z), part(net.clone().scale(1, -1, 1).translate(0, 4.6, 0), 0x3c452c, p.x, p.y, p.z))
      for (const [x, z] of [[-3.8, -3.2], [3.8, -3.2], [-3.8, 3.2], [3.8, 3.2]]) g.push(cyl(0.05, 0.05, 2.3, 5, 0x4b3b2a, p.x + x, p.y + 0.9, p.z + z))
      g.push(cyl(0.035, 0.05, 7.5, 5, 0x333333, p.x + 4.6, p.y + 3.4, p.z + s), box(1.1, 0.04, 0.04, 0x222222, p.x + 4.6, p.y + 6.7, p.z + s), box(0.8, 0.04, 0.04, 0x222222, p.x + 4.6, p.y + 6.3, p.z + s), box(0.9, 0.45, 0.6, 0x4d5638, p.x - 2, p.y + 0.22, p.z + 0.5 * s, 0, 0.3), box(0.6, 0.35, 0.45, 0x2b2e30, p.x + 2, p.y + 0.18, p.z, 0, -0.2))
    }
    for (let x = -C.halfW; x < C.halfW; x += 5) { // drótakadály a frontvonalon
      const X = x + R() * 2, Z = (R() - 0.5) * 2, y = T.height(X, Z)
      const id = 'w' + this.wire.size; this.wire.set(id, X); at = this.count(g, g.length); seen = g.length
      own(id, [cyl(0.05, 0.06, 1.5, 4, 0x4b3b2a, X, y + 0.6, Z, 0.2, (R() - 0.5) * 0.5), cyl(0.05, 0.06, 1.7, 4, 0x4b3b2a, X + 0.3, y + 0.5, Z, 0.9, 0.6), box(5.2, 0.025, 0.025, 0x3a3532, X + 2.5, y + 1, Z, 0, 0, (R() - 0.5) * 0.08), box(5.2, 0.025, 0.025, 0x3a3532, X + 2.5, y + 0.55, Z, 0, 0, (R() - 0.5) * 0.1)])
    }
    this.solid = new THREE.Mesh(merge(g), mat); this.tiles(this.solid.geometry, 110)
  }
  /** A közös hálót csempékre bontja (közös csúcsadatokkal), hogy a látótéren kívüli részek ne rajzolódjanak ki. */
  private tiles(geo: THREE.BufferGeometry, size: number) {
    const P = geo.attributes.position.array, I = geo.index?.array, n = I ? I.length : P.length / 3, cells = new Map<number, number[]>()
    for (let i = 0; i < n; i += 3) {
      const a = I ? I[i] : i, k = Math.floor(P[a * 3] / size) * 1000 + Math.floor(P[a * 3 + 2] / size); let c = cells.get(k); if (!c) cells.set(k, c = [])
      c.push(a, I ? I[i + 1] : i + 1, I ? I[i + 2] : i + 2)
    }
    const v = new THREE.Vector3()
    for (const c of cells.values()) {
      const t = new THREE.BufferGeometry(), b = new THREE.Box3(); for (const [k, at] of Object.entries(geo.attributes)) t.setAttribute(k, at)
      t.setIndex(new THREE.BufferAttribute(new Uint32Array(c), 1)); for (const i of c) b.expandByPoint(v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]))
      t.boundingBox = b; t.boundingSphere = b.getBoundingSphere(new THREE.Sphere())
      const m = new THREE.Mesh(t, mat); m.castShadow = m.receiveShadow = true; this.scene.add(m)
    }
  }

  // ---- rombolható tárgyak: ép állapotban egyetlen közös hálóban vannak, sérüléskor kapnak sajátot ----
  private solid!: THREE.Mesh; private spans = new Map<string, [number, number]>(); private broken = new Map<string, THREE.Mesh>(); private dirty = new Set<string>()
  private where: { m: THREE.InstancedMesh; n: number }[] = []; private falling: { id: number; t: number; q: THREE.Quaternion; dx: number; dz: number; base: THREE.Matrix4 }[] = []
  private wire = new Map<string, number>()
  private bits = this.pool(new THREE.BoxGeometry(1, 0.6, 0.8), 900); private stumps = this.pool(new THREE.CylinderGeometry(0.9, 1.1, 1, 8), 400); private bi = 0; private si = 0
  private pool(g: THREE.BufferGeometry, n: number) { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.95 }), n); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.setColorAt(0, col(0xffffff)); return m }
  private count(g: THREE.BufferGeometry[], to: number, base = 0) { let n = base; if (!base) for (let i = 0; i < to; i++) n += g[i].attributes.position.count; return n }
  private boxGeos(b: Box): THREE.BufferGeometry[] {
    const T = this.w.terrain, R = rng(Math.round(b.x * 71 + b.z * 13)), w = b.hw * 2, d = b.hd * 2, h = b.y1 - b.y0, g: THREE.BufferGeometry[] = []
    if (b.kind === 'wall') return [box(w, h, d, 0x8b7f6d, b.x, (b.y0 + b.y1) / 2, b.z)]
    if (b.kind === 'sandbag') {
      const along = b.hd > b.hw, L = along ? d : w, lo = Math.max(b.y0, Math.min(T.height(b.x - b.hw, b.z - b.hd), T.height(b.x + b.hw, b.z + b.hd), T.height(b.x, b.z)) - 0.5), rows = Math.ceil((b.y1 - lo) / 0.28)
      for (let r = 0; r < rows; r++) for (let q = -L / 2 + (r % 2 ? 0.55 : 0.3); q < L / 2; q += 0.62) {
        const s = 0.95 + R() * 0.12
        g.push(part(new THREE.IcosahedronGeometry(0.36, 1).scale(along ? 1.1 : 0.98 * s, 0.5, along ? 0.98 * s : 1.1), [0x8c7f5f, 0x7e7355, 0x978a69][Math.floor(R() * 3)], b.x + (along ? 0 : q), b.y1 - 0.12 - r * 0.28, b.z + (along ? q : 0)))
      }
      return g
    }
    const ry = (d > w ? 0 : Math.PI / 2) + (R() < 0.5 ? Math.PI : 0), dead = b.hp === 0, base = b.y1 - (dead ? 0.7 : 1.7), A = dead ? 0x1d1816 : 0x4c372b, B = dead ? 0x141110 : 0x352a24
    const t = merge(dead ? [box(3, 0.45, 5.8, A, 0, 0.3, 0, 0.05, 0.08, 0.06), box(0.6, 0.6, 4.2, B, -1.5, 0.25, 0.7, 0, 0.2, 0.2), box(0.6, 0.5, 5, B, 1.6, 0.2, -0.3, 0, -0.15, -0.3), cyl(1, 1.25, 0.65, 9, B, 1.1, 0.45, 2.3, 1.1, 0.4), cyl(0.09, 0.1, 2.6, 7, B, -0.8, 0.5, -2.4, 1.5, 0.7)]
      : [box(3.2, 0.75, 6.4, A, 0, 0.95, 0), box(0.6, 0.85, 6.5, B, -1.45, 0.42, 0), box(0.6, 0.85, 6.5, B, 1.45, 0.42, 0), box(3, 0.4, 1.2, A, 0, 1, -3.1, 0.6), cyl(1, 1.25, 0.65, 9, B, 0.15, 1.65, 0.3), cyl(0.09, 0.1, 3.4, 7, B, 0.3, 1.5, -2.2, Math.PI / 2 - 0.12), ...[-2.2, -1.1, 0, 1.1, 2.2].flatMap(z => [-1.72, 1.72].map(x => cyl(0.38, 0.38, 0.14, 9, 0x2a2320, x, 0.4, z, 0, Math.PI / 2)))])
    t.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(b.x, base, b.z)); return [t]
  }
  private houseGeos(H: House, i: number): THREE.BufferGeometry[] {
    const R = rng(i * 97 + 5), g: THREE.BufferGeometry[] = [], wall = [0xa79c86, 0x8d8a7c, 0x9a7f66, 0xb3ab97][Math.floor(R() * 4)], tile = [0x5d4437, 0x4b4b4d, 0x6b4a39][Math.floor(R() * 3)], W = H.along ? H.hw * 2 : H.hd * 2, top = H.y + H.h + 0.15
    const has = (x: number, y: number, z: number, kind: string) => H.parts.some(b => b.kind === kind && Math.abs(b.x - x) <= b.hw + 0.05 && Math.abs(b.z - z) <= b.hd + 0.05 && y >= b.y0 && y <= b.y1)
    const segs = new Set<number>()
    for (const b of H.parts) {
      if (b.kind !== 'roof') { g.push(box(b.hw * 2, b.y1 - b.y0, b.hd * 2, b.kind === 'house' ? wall : b.kind === 'crate' ? 0x6b5236 : 0xa39e92, b.x, (b.y0 + b.y1) / 2, b.z)); continue }
      if (segs.has(b.seg!)) continue; segs.add(b.seg!)
      const roof = new THREE.CylinderGeometry(W * 0.62, W * 0.62, (H.along ? b.hd : b.hw) * 2, 3, 1).rotateX(-Math.PI / 2) as THREE.BufferGeometry
      roof.scale(1.08, 0.62, 1); g.push(part(roof, tile, b.x, top + W * 0.19, b.z, 0, H.along ? 0 : Math.PI / 2))
    }
    g.push(box(H.hw * 2, 0.1, H.hd * 2, H.down ? 0x574c3f : 0x6f5a42, H.x, H.y, H.z)) // padló
    const cx = H.x + (H.along ? W * 0.2 : H.hw * 0.5), cz = H.z + (H.along ? H.hd * 0.5 : W * 0.2)
    if (has(cx, top + 0.2, cz, 'roof')) g.push(box(0.6, 1.5, 0.6, 0x6e5548, cx, top + W * 0.45, cz)) // kémény
    for (const d of H.doors) for (const s of [-1, 1]) if (has(d.x + d.nz * s * 0.95, H.y + 2.2, d.z + d.nx * s * 0.95, 'house')) g.push(box(d.nx ? 0.34 : 0.12, 2.5, d.nx ? 0.12 : 0.34, 0x4b3a2c, d.x + d.nz * s * 0.75, H.y + 1.25, d.z + d.nx * s * 0.75)) // ajtófélfa
    return g
  }
  private rebuild(src: string) {
    const T = this.w.terrain, span = this.spans.get(src)
    if (span) { // az ép változat eltüntetése a közös hálóból
      const a = this.solid.geometry.attributes.position as THREE.BufferAttribute; (a.array as Float32Array).fill(0, span[0] * 3, (span[0] + span[1]) * 3); a.addUpdateRange(span[0] * 3, span[1] * 3); a.needsUpdate = true; this.spans.delete(src)
    }
    const old = this.broken.get(src); if (old) { this.scene.remove(old); old.geometry.dispose(); this.broken.delete(src) }
    const g = src[0] === 'h' ? this.houseGeos(T.houses[Number(src.slice(1))], Number(src.slice(1))) : T.boxes.filter(b => b.src === src).flatMap(b => this.boxGeos(b))
    if (!g.length) return
    const m = new THREE.Mesh(merge(g), mat); m.castShadow = m.receiveShadow = true; this.scene.add(m); this.broken.set(src, m)
  }
  private litter(x: number, y: number, z: number, size: number, color: number, spread: number) {
    const o = new THREE.Object3D(), r = () => Math.random() - 0.5, X = x + r() * spread, Z = z + r() * spread, s = size * (0.5 + Math.random()), im = this.bits, gy = this.w.terrain.height(X, Z)
    o.position.set(X, Math.min(y, gy) + s * 0.2, Z); o.rotation.set(r(), r() * 6, r()); o.scale.setScalar(s); o.updateMatrix()
    im.setMatrixAt(this.bi, o.matrix); im.setColorAt(this.bi, new THREE.Color(color).multiplyScalar(0.75 + Math.random() * 0.4)); this.bi = (this.bi + 1) % 900; im.count = Math.min(900, Math.max(im.count, this.bi || 900)); im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true
  }
  private smash(b: Break) {
    const fx = this.fx, r = () => Math.random() - 0.5, { x, y, z } = b.pos, soil = b.kind === 'ground', wood = b.kind === 'tree' || b.kind === 'crate', c = soil ? 0x3f3124 : wood ? 0x6b5236 : b.kind === 'roof' ? 0x5d4437 : b.kind === 'wreck' ? 0x2a2320 : b.kind === 'sandbag' ? 0x8c7f5f : 0x93866f
    if (b.src) this.dirty.add(b.src)
    if (b.cells) { this.crater(b.cells); if (Math.abs(z) < 5) for (const [k, X] of this.wire) if (Math.abs(X + 1.5 - x) < b.n * 0.2 + 1.5) { this.dirty.add(k); this.wire.delete(k) } }
    const near = this.cam.position.distanceTo(new THREE.Vector3(x, y, z)) < 400, sp = b.collapse ? 9 : b.n > 7 ? 2.4 : 0.8
    for (let i = 0; i < Math.min(b.n, 60); i++) if (b.kind !== 'tree') this.litter(x, y, z, b.collapse ? 0.75 : soil ? 0.22 : b.n > 7 ? 0.4 : 0.18, c, soil ? b.n * 0.55 : sp)
    if (near) {
      for (let i = 0; i < Math.min(b.n * 2, 50); i++) fx.add(x + r() * sp * 0.6, y + r(), z + r() * sp * 0.6, r() * 8, 1 + Math.random() * 5, r() * 8, 1.1, 0.16, 0.12, c, 1, 13)
      for (let i = 0; i < Math.min(3 + b.n / 2, 34); i++) fx.add(x + r() * sp, y + r() * 1.5, z + r() * sp, r() * 2.5, 0.4 + Math.random() * 1.5, r() * 2.5, 1.2 + Math.random() * (b.collapse ? 4 : 1.2), 0.5, b.collapse ? 7 : 2.2, wood ? 0x8a7a5c : 0xa89c88, 0.55)
    }
    if (b.collapse) this.shake = Math.max(this.shake, clamp(1.2 - this.cam.position.distanceTo(new THREE.Vector3(x, y, z)) / 50, 0, 1))
    if (b.tree !== undefined) {
      const t = this.w.terrain.trees[b.tree], p = this.where[b.tree], base = new THREE.Matrix4(), o = new THREE.Object3D(); p.m.getMatrixAt(p.n, base)
      this.falling.push({ id: b.tree, t: 0, q: new THREE.Quaternion(), dx: b.dx, dz: b.dz, base })
      o.position.set(t.x, t.y + 0.3, t.z); o.scale.set(t.r, 0.55 + Math.random() * 0.3, t.r); o.rotation.set(r() * 0.2, 0, r() * 0.2); o.updateMatrix(); this.stumps.setMatrixAt(this.si, o.matrix); this.stumps.setColorAt(this.si, col(t.kind === 1 ? 0x9a8f78 : 0x6b4f37)); this.si = (this.si + 1) % 400; this.stumps.count = Math.min(400, Math.max(this.stumps.count, this.si || 400)); this.stumps.instanceMatrix.needsUpdate = true; this.stumps.instanceColor!.needsUpdate = true
    }
  }
  // ---- kráterek: a sérült talajcellák finom hálót kapnak, a durva háromszögeik eltűnnek ----
  private land: { mesh: THREE.Mesh; at: Map<number, number>; cells: Set<number>; fine: THREE.Mesh | null }[] = []; private gn!: Float32Array; private gc!: Float32Array; private gw!: Float32Array; private torn = new Set<number>()
  private crater(cells: number[]) {
    const { nx } = this.w.terrain, per = Math.ceil((nx - 1) / CHUNK)
    for (const k of cells) { const c = Math.floor(Math.floor(k / nx) / CHUNK) * per + Math.floor((k % nx) / CHUNK); this.land[c].cells.add(k); this.torn.add(c) }
  }
  /** Egy rácspont földút-adatai a talaj árnyalójának: előjeles távolság és jelenlét. */
  private lane(k: number): [number, number] { const o = this.w.terrain.off[k]; return [clamp(o, -14, 14), Math.abs(o) < 9 ? 1 : 0] }
  private regrade(c: number) {
    const T = this.w.terrain, L = this.land[c], { nx, cell, x0, z0 } = T, pos: number[] = [], nor: number[] = [], co: number[] = [], wt: number[] = [], rd: number[] = [], idx: number[] = [], S1 = SUB + 1, st = cell / SUB
    const index = L.mesh.geometry.index!, N = new THREE.Vector3(), col3 = new THREE.Color(), dirt = new THREE.Color()
    for (const k of L.cells) {
      const at = L.at.get(k); if (at !== undefined) { for (let q = 0; q < 6; q++) index.setX(at + q, 0); index.needsUpdate = true; L.at.delete(k) }
      const i = k % nx, j = Math.floor(k / nx), o = T.pits[T.pitAt[k]], v0 = pos.length / 3
      for (let b = 0; b <= SUB; b++) for (let a = 0; a <= SUB; a++) {
        const x = x0 + i * cell + a * st, z = z0 + j * cell + b * st, fx = a / SUB, fz = b / SUB, d = o[b * S1 + a]
        // a durva háló értéke ugyanazzal a háromszögeléssel, így a szélén nincs varrat
        const tri = (A: Float32Array, m: number) => { const B = A[(k + 1) * 3 + m], D = A[(k + nx) * 3 + m], q = fx + fz < 1 ? A[k * 3 + m] : A[(k + nx + 1) * 3 + m]; return fx + fz < 1 ? q + (B - q) * fx + (D - q) * fz : q + (D - q) * (1 - fx) + (B - q) * (1 - fz) }
        pos.push(x, T.height(x, z), z)
        N.set(tri(this.gn, 0), tri(this.gn, 1), tri(this.gn, 2)); N.x -= (T.pit(x + 0.4, z) - T.pit(x - 0.4, z)) / 0.8; N.z -= (T.pit(x, z + 0.4) - T.pit(x, z - 0.4)) / 0.8; N.normalize(); nor.push(N.x, N.y, N.z)
        const w = clamp(Math.abs(d) * 7, 0, 1); col3.setRGB(tri(this.gc, 0), tri(this.gc, 1), tri(this.gc, 2)); dirt.copy(P.mud).lerp(P.dark, smooth(0.1, 0.8, -d)).multiplyScalar(0.85 + ((a * 7 + b * 13 + k) % 5) * 0.06); col3.lerp(dirt, w); co.push(col3.r, col3.g, col3.b); wt.push(lerp(tri(this.gw, 0), 1, w), tri(this.gw, 1), tri(this.gw, 2)); { const [r0, m0] = this.lane(fx + fz < 1 ? k : k + nx + 1), [r1, m1] = this.lane(k + 1), [r2, m2] = this.lane(k + nx), p = fx + fz < 1 ? fx : 1 - fz, q = fx + fz < 1 ? fz : 1 - fx; rd.push(r0 + (r1 - r0) * p + (r2 - r0) * q, (m0 + (m1 - m0) * p + (m2 - m0) * q) * (1 - w)) }
        if (a < SUB && b < SUB) { const p = v0 + b * S1 + a; idx.push(p, p + S1, p + 1, p + 1, p + S1, p + S1 + 1) }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(wt, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(rd, 2)); g.setIndex(idx)
    if (L.fine) { L.fine.geometry.dispose(); L.fine.geometry = g } else { L.fine = new THREE.Mesh(g, L.mesh.material); L.fine.receiveShadow = true; this.scene.add(L.fine) }
  }
  private updateBroken(dt: number) {
    for (const s of this.dirty) this.rebuild(s)
    this.dirty.clear()
    if (this.torn.size) { for (const c of this.torn) this.regrade(c); this.torn.clear(); this.grassAt.x = 1e9 }
    if (!this.falling.length) return
    const m = new THREE.Matrix4(), ax = new THREE.Vector3(), T = this.w.terrain
    this.falling = this.falling.filter(f => {
      f.t += dt; const t = T.trees[f.id], p = this.where[f.id], k = Math.min(1, f.t / 1.7), gone = clamp((f.t - 9) / 2, 0, 1)
      const slope = Math.atan2(T.height(t.x + f.dx * t.h * 0.7, t.z + f.dz * t.h * 0.7) - t.y, t.h * 0.7)
      f.q.setFromAxisAngle(ax.set(f.dz, 0, -f.dx), k * k * (1.5 - slope)); m.makeRotationFromQuaternion(f.q)
      const b = f.base.clone().setPosition(0, 0, 0); m.multiply(b); if (gone) m.scale(ax.setScalar(Math.max(1e-3, 1 - gone)))
      m.setPosition(t.x, t.y + 0.35, t.z); if (gone >= 1) m.makeScale(0, 0, 0)
      p.m.setMatrixAt(p.n, m); p.m.instanceMatrix.needsUpdate = true
      return gone < 1
    })
  }
  private flag(p: V3) {
    const pole = new THREE.Mesh(merge([cyl(0.045, 0.06, 5.4, 6, 0xb7b0a0, 0, 2.5, 0), cyl(0.5, 0.65, 0.3, 8, 0x6d675a, 0, 0.05, 0)]), mat); pole.position.set(p.x, p.y, p.z); pole.castShadow = true
    const cg = new THREE.PlaneGeometry(2, 1.25, 10, 1).translate(1.05, 0, 0)
    const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, emissive: 0x222222, roughness: 0.9 })
    cm.onBeforeCompile = s => { s.uniforms.uT = this.time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z+=sin(position.x*3.2-uT*6.)*.13*position.x;transformed.y-=position.x*position.x*.05;') }
    const cloth = new THREE.Mesh(cg, cm); cloth.position.set(p.x, p.y + 1, p.z); cloth.visible = false; cloth.castShadow = true
    const ring = new THREE.Mesh(new THREE.RingGeometry(C.flagRadius - 0.12, C.flagRadius, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2e6c0, transparent: true, opacity: 0.5, depthTest: false }))
    ring.position.set(p.x, p.y + 0.15, p.z); this.scene.add(pole, cloth, ring)
    return { cloth, ring }
  }
  /** Fűcsomó: hajlított szálak, tövüknél sötétebbek; a normáljuk felfelé néz, hogy a talajjal együtt világosodjanak. */
  private makeGrass() {
    const pos: number[] = [], co: number[] = [], R = rng(5)
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = Math.sqrt(i / 11) * 0.42, x = Math.cos(a) * r, z = Math.sin(a) * r, b = R() * 3.14, w = 0.011 + R() * 0.012, h = 0.5 + R() * 0.62, l = 0.1 + R() * 0.28, t = R() * 6.28, lx = Math.cos(t) * l, lz = Math.sin(t) * l, cx = Math.cos(b), cz = Math.sin(b), tone = 0.85 + R() * 0.4, seed = R() < 0.18
      const P0 = [x, -0.06, z], P1 = [x + lx * 0.3, h * 0.55, z + lz * 0.3], P2 = [x + lx, h, z + lz], q = (p: number[], k: number) => [p[0] + cx * k, p[1], p[2] + cz * k]
      const A = q(P0, -w), B = q(P0, w), D = q(P1, w * 0.85), E = q(P1, -w * 0.85), F = q(P2, seed ? w * 1.2 : 0)
      pos.push(...A, ...B, ...D, ...A, ...D, ...E, ...E, ...D, ...F); const lo = 0.34, mi = 0.85 * tone, hi = (seed ? 1.5 : 1.15) * tone
      co.push(lo, lo, lo * 0.9, lo, lo, lo * 0.9, mi, mi, mi * 0.9, lo, lo, lo * 0.9, mi, mi, mi * 0.9, mi, mi, mi * 0.9, mi, mi, mi * 0.9, mi, mi, mi * 0.9, hi, hi * 0.97, hi * 0.8)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 })
    m.onBeforeCompile = s => {
      s.uniforms.uT = this.time; s.uniforms.uC = this.grassEye
      s.vertexShader = 'uniform float uT;uniform vec3 uC;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        {vec3 ip=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float gust=sin(uT*.7+ip.x*.05+ip.z*.03)*.5+.6,y=max(0.,position.y);transformed.y*=smoothstep(${GRASS}.,${GRASS - 14}.,distance(ip.xz,uC.xz));
        transformed.x+=(sin(uT*1.9+ip.x*.35+ip.z*.2+position.x*3.)*.11*gust+.05*gust)*y*y;transformed.z+=cos(uT*1.6+ip.z*.4+position.z*4.)*.06*gust*y*y;}`)
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
    }
    const im = new THREE.InstancedMesh(g, m, QUALITY[2].grass); im.frustumCulled = false; im.receiveShadow = true; im.setColorAt(0, col(0xffffff)); im.count = 0; this.scene.add(im)
    return im
  }
  private grassEye = { value: new THREE.Vector3() }; private grassJob: { j: number; end: number; n: number; x: number; z: number; near: House[] } | null = null
  private grassM = new Float32Array(QUALITY[2].grass * 16); private grassC = new Float32Array(QUALITY[2].grass * 3)
  /** A fű a kamerával együtt mozog; az újraültetés több képkockára oszlik, hogy ne akadjon. */
  private updateGrass() {
    const T = this.w.terrain, p = this.cam.position, max = QUALITY[this.q].grass, im = this.grass, RAD = GRASS, S = Math.sqrt((RAD * RAD * 3.14) / max) * 0.93
    this.grassEye.value.copy(p); im.visible = p.y - T.height(p.x, p.z) < 45
    if (!im.visible) return
    const dist = Math.hypot(p.x - this.grassAt.x, p.z - this.grassAt.z)
    if (!this.grassJob) { if (dist < 4) return; this.grassAt = { x: p.x, z: p.z }; this.grassJob = { j: Math.floor((p.z - RAD) / S), end: (p.z + RAD) / S, n: 0, x: p.x, z: p.z, near: T.houses.filter(h => Math.hypot(h.x - p.x, h.z - p.z) < RAD + 10) } }
    const J = this.grassJob, c = this.gray2, M = this.grassM, rows = dist > 20 ? 1e9 : Math.ceil((RAD * 2) / S / 8)
    for (let q = 0; q < rows && J.j < J.end; q++, J.j++) for (let i = Math.floor((J.x - RAD) / S); i < (J.x + RAD) / S && J.n < max; i++) {
      const h1 = Math.sin(i * 127.1 + J.j * 311.7) * 43758.5, a = h1 - Math.floor(h1), h2 = Math.sin(i * 269.5 + J.j * 183.3) * 28001.8, b = h2 - Math.floor(h2)
      const x = (i + a) * S, z = (J.j + b) * S, d = Math.hypot(x - J.x, z - J.z)
      if (d > RAD || (this.rest && d < 3.5)) continue
      if (J.near.some(h => Math.abs(x - h.x) < h.hw + 0.35 && Math.abs(z - h.z) < h.hd + 0.35)) continue
      const f = T.sample(T.forest, x, z), m = T.sample(T.marsh, x, z), dirt = T.sample(T.dirt, x, z)
      if (a < dirt * 1.2 || b < f * 0.6 || Math.abs(T.pit(x, z)) > 0.04) continue
      const rg = T.roadGap(x, z); if (rg < 2.5 && (rg > 0.4 || b > 0.45) && a < 0.96) continue // a keréknyomban nem nő fű
      const y = T.height(x, z); if (y < -0.5) continue
      const h = (m > 0.4 ? 1.45 : f > 0.5 ? 0.5 : 0.85) * (0.6 + b * 0.65) * (0.8 + 0.35 * T.noise(x / 9, z / 9, 72)), t = a * 40, w = 0.95 + b * 0.5, k = J.n * 16
      M[k] = Math.cos(t) * w; M[k + 1] = 0; M[k + 2] = -Math.sin(t) * w; M[k + 3] = 0; M[k + 4] = 0; M[k + 5] = h; M[k + 6] = 0; M[k + 7] = 0; M[k + 8] = Math.sin(t) * w; M[k + 9] = 0; M[k + 10] = Math.cos(t) * w; M[k + 11] = 0; M[k + 12] = x; M[k + 13] = y; M[k + 14] = z; M[k + 15] = 1
      c.copy(P.dry).lerp(P.green, smooth(-0.35, 0.45, T.noise(x / 45, z / 45, 70) + T.noise(x / 13, z / 13, 71) * 0.35)).lerp(P.marsh, m * 0.6).lerp(P.wood, f * 0.6).multiplyScalar(0.95 + a * 0.4); this.grassC.set([c.r, c.g, c.b], J.n * 3); J.n++
    }
    if (J.j < J.end) return
    ;(im.instanceMatrix.array as Float32Array).set(M); (im.instanceColor!.array as Float32Array).set(this.grassC); im.count = J.n; im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true; this.grassJob = null
  }
  /** Grafikai fokozat váltása menet közben is. */
  setQuality(q: Quality) { this.q = q; this.grassAt.x = 1e9; this.grassJob = null; const s = this.sun.shadow; if (s.mapSize.x !== QUALITY[q].shadow) { s.mapSize.set(QUALITY[q].shadow, QUALITY[q].shadow); s.map?.dispose(); s.map = null } s.normalBias = Math.min(0.17, 350 / QUALITY[q].shadow) }

  /** Napszak szerinti fények, és a drón hőképe. */
  private daylight(drone: Drone | null) {
    const d = this.w.day, a = LIGHT[d.i], b = LIGHT[d.j], k = d.k, u = (this.sky.material as THREE.ShaderMaterial).uniforms, fog = this.scene.fog as THREE.Fog
    ;(u.sun.value as THREE.Vector3).lerpVectors(a.dir, b.dir, k).normalize()
    this.sun.color.lerpColors(a.sun, b.sun, k); this.sun.intensity = lerp(a.si, b.si, k) * 1.18
    this.hemi.color.lerpColors(a.sky, b.sky, k); this.hemi.groundColor.lerpColors(a.gnd, b.gnd, k); { const g = this.hemi.groundColor, m = (g.r + g.g + g.b) / 3; g.lerp(this.gray2.setScalar(m), 0.5) } this.hemi.intensity = lerp(a.hi, b.hi, k) * (0.62 + 0.4 * lerp(a.star, b.star, k))
    fog.color.lerpColors(a.fog, b.fog, k); fog.far = lerp(a.far, b.far, k); fog.near = fog.far * 0.1
    for (const n of ['zen', 'cloud', 'glow'] as const) (u[n].value as THREE.Color).lerpColors(a[n], b[n], k)
    u.star.value = lerp(a.star, b.star, k)
    // köd és eső: szürkébb ég, gyengébb nap, rövidebb látás
    const wet = Math.max(d.rain * 0.85, d.fog)
    if (wet > 0) {
      const lum = fog.color.r * 0.3 + fog.color.g * 0.55 + fog.color.b * 0.15, gray = this.gray.setRGB(lum * 0.97, lum, lum * 1.02).multiplyScalar(1 - d.rain * 0.35)
      fog.color.lerp(gray, wet); this.sun.intensity *= 1 - wet * 0.8; this.hemi.intensity *= 1 - d.rain * 0.18
      for (const n of ['zen', 'cloud'] as const) (u[n].value as THREE.Color).lerp(this.gray2.copy(gray).multiplyScalar(n === 'zen' ? lerp(0.78, 0.97, d.fog) : lerp(0.62, 1, d.fog)), wet)
      ;(u.glow.value as THREE.Color).multiplyScalar(1 - wet); u.star.value *= 1 - wet
      fog.far *= (1 - d.fog * 0.79) * (1 - d.rain * 0.42); fog.near = fog.far * lerp(0.1, -0.12, d.fog)
    }
    const on = !!drone?.thermal
    if (on) {
      // egyenletes, szürke háttér; a testek annyira ütnek el tőle, amennyire a napszak engedi
      this.sun.intensity = 0.7; this.hemi.color.set(0x8a8a8a); this.hemi.groundColor.set(0x777777); this.hemi.intensity = 2.1
      fog.color.set(0x3c3c3c); fog.near = 15; fog.far = lerp(100, 330, smooth(0.2, 0.9, d.heat)) * d.hot; u.zen.value.set(0x191919); u.cloud.value.set(0x222222); u.glow.value.set(0); u.star.value = 0
      hotMat.color.setScalar(lerp(0.13, 1.6, smooth(0.15, 0.9, d.heat)))
    }
    WET.value += (d.rain - WET.value) * 0.01; this.skyTone.value.copy(fog.color).lerp(u.zen.value as THREE.Color, 0.35)
    u.fog.value.copy(fog.color); this.fx.mat.uniforms.fog.value.copy(fog.color)
    if (on !== this.thermal) {
      this.thermal = on
      document.getElementById('gl')!.style.filter = on ? 'grayscale(1) contrast(1.25)' : ''
      if (!on) for (const r of this.rigs) this.paint(r, mat)
    }
    if (on) this.w.soldiers.forEach((s, i) => this.paint(this.rigs[i], s.alive ? hotMat : mat))
  }
  private gray = new THREE.Color(); private gray2 = new THREE.Color()
  /** Eső: a kamera körüli dobozban körbeforgó cseppek; a közeli ház fedele alá nem hullanak. */
  private rain = this.makeRain()
  private makeRain() {
    const N = 2600, S = [34, 22, 34], pos = new Float32Array(N * 6), end = new Float32Array(N * 2)
    for (let i = 0; i < N; i++) { const p = [Math.random(), Math.random(), Math.random()]; pos.set([...p, ...p], i * 6); end[i * 2 + 1] = 1 }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('e', new THREE.BufferAttribute(end, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, col: { value: new THREE.Color() }, a: { value: 0 }, H: { value: new THREE.Vector4(0, 0, -1, -1) }, top: { value: 0 } },
      vertexShader: `attribute float e;uniform float t;uniform vec3 eye;uniform vec4 H;uniform float top;varying float v;
        void main(){vec3 S=vec3(${S.map(n => n.toFixed(1)).join(',')});vec3 w=vec3(1.6,-19.,.7);vec3 p=mod(position*S+w*t-eye,S)-S*.5+eye;v=smoothstep(17.,9.,distance(p.xz,eye.xz))*(1.-e*.7);
        if(abs(p.x-H.x)<H.z&&abs(p.z-H.y)<H.w&&p.y<top)v=0.;p-=w*.032*e;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: 'varying float v;uniform vec3 col;uniform float a;void main(){float k=v*a;if(k<.01)discard;gl_FragColor=vec4(col,k);\n#include <colorspace_fragment>\n}',
    }), q = new THREE.LineSegments(g, m)
    q.frustumCulled = false; q.visible = false; return q
  }
  private updateRain(dt: number) {
    const w = this.w, T = w.terrain, r = w.day.rain, c = this.cam.position, u = (this.rain.material as THREE.ShaderMaterial).uniforms
    this.rain.visible = r > 0.02; if (!this.rain.visible) return
    u.t.value = this.time.value % 340; u.eye.value.copy(c); u.a.value = r * (this.thermal ? 0.25 : 0.5); u.col.value.copy((this.scene.fog as THREE.Fog).color).lerp(this.gray2.set(0xffffff), 0.35)
    const H = T.houses.filter(h => h.parts.some(b => b.kind === 'ceiling')).reduce((a, b) => (!a || Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a), null as House | null)
    if (H) { u.H.value.set(H.x, H.z, H.hw, H.hd); u.top.value = H.y + H.h } else u.H.value.set(0, 0, -1, -1)
    for (let n = r * dt * 90; n > 0; n--) if (Math.random() < n) { // fröccsenés
      const a = Math.random() * 6.28, l = 1.5 + Math.random() * 11, x = c.x + Math.cos(a) * l, z = c.z + Math.sin(a) * l, y = T.height(x, z); if (c.y - y > 12 || T.inside({ x, z })) continue
      this.fx.add(x, Math.max(y, -0.1) + 0.04, z, 0, 0.7, 0, 0.22, 0.03, 0.12, 0xc8ced2, 0.45, 5)
    }
  }
  private paint(r: Rig, m: THREE.Material) { if (r.root.userData.m !== m) { r.root.userData.m = m; r.root.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = m }) } }

  /** A szimuláció eseményeinek látványa. */
  event(e: Ev, me: Soldier | null) {
    const fx = this.fx, r = () => Math.random() - 0.5
    if (e.t === 'shot') {
      const mine = e.who === me, a = new THREE.Vector3(e.from.x, e.from.y - 0.12, e.from.z), b = new THREE.Vector3(e.to.x, e.to.y, e.to.z)
      if (mine) { this.kick = e.who.weapon === 2 ? 1.6 : 1; a.setFromMatrixPosition(this.muzzle.matrixWorld) } else a.addScaledVector(b.clone().sub(a).normalize(), 0.9)
      if (a.distanceTo(this.cam.position) < 500) {
        const t = this.tracers[this.ti = (this.ti + 1) % this.tracers.length]
        t.m.position.copy(a); t.m.lookAt(b); t.m.scale.set(1, 1, Math.min(a.distanceTo(b), 60)); t.m.visible = true; t.life = 0.055
        if (this.flash.intensity < 25 && a.distanceTo(this.cam.position) < 90) { this.flash.position.copy(a); this.flash.intensity = 25 }
        if (!mine) fx.add(a.x, a.y, a.z, 0, 0, 0, 0.07, 0.6, 0.35, 0xffc860, 1)
        if (e.hit) { fx.add(b.x, b.y, b.z, r(), 1.5, r(), 0.6, 0.15, 0.9, 0x8b7a60, 0.7); fx.add(b.x, b.y, b.z, r() * 4, 3, r() * 4, 0.5, 0.08, 0.05, 0x4a3b2c, 1, 9) }
      }
    } else if (e.t === 'boom') {
      const { x, y, z } = e.pos
      if (!e.armed) { for (let i = 0; i < 8; i++) fx.add(x, y, z, r() * 5, r() * 4, r() * 5, 0.8, 0.15, 0.1, 0x222222, 1, 9); return }
      for (let i = 0; i < 14; i++) fx.add(x + r(), y + r(), z + r(), r() * 9, r() * 7 + 2, r() * 9, 0.34 + Math.random() * 0.3, 1.8, 5.5, i % 2 ? 0xffb347 : 0xff6a1f, 1)
      for (let i = 0; i < 18; i++) fx.add(x + r() * 2, y + r(), z + r() * 2, r() * 7, 2 + Math.random() * 4, r() * 7, 2 + Math.random() * 2.5, 1.6, 6.5, i % 3 ? 0x3b3630 : 0x6a5f50, 0.6)
      for (let i = 0; i < 26; i++) fx.add(x, y, z, r() * 22, 4 + Math.random() * 12, r() * 22, 1.3, 0.2, 0.12, 0x33271d, 1, 14)
      for (let i = 0; i < 44; i++) { const a = Math.random() * 6.28, s = 35 + Math.random() * 35; fx.add(x, y + 0.3, z, Math.cos(a) * s, Math.random() * 14 - 1, Math.sin(a) * s, 0.35, 0.16, 0.05, 0xffdf9a, 1, 5) } // repeszek
      this.flash.position.set(x, y + 1, z); this.flash.intensity = 900
      this.shake = Math.max(this.shake, clamp(1.4 - this.cam.position.distanceTo(new THREE.Vector3(x, y, z)) / 45, 0, 1))
    } else if (e.t === 'break') this.smash(e.b)
    else if (e.t === 'bike') { const p = e.bike.pos; if (e.what === 'fall' || e.what === 'boom') for (let i = 0; i < 12; i++) fx.add(p.x + r(), p.y + 0.3, p.z + r(), r() * 5, 1.5 + Math.random() * 2, r() * 5, 1.3, 0.3, 2, 0x8f8069, 0.5) }
    else if (e.t === 'slash') { if (e.who === me) this.swing = 1 }
    else if (e.t === 'kill' && e.how !== 'switch') for (let i = 0; i < 5; i++) fx.add(e.victim.pos.x, e.victim.pos.y + 1, e.victim.pos.z, r() * 2, r() * 2, r() * 2, 0.5, 0.2, 0.9, 0x5a2a22, 0.6)
    else if (e.t === 'spawn') { const i = e.who.id; if (this.rigs[i].root.userData.role !== e.who.role) { this.scene.remove(this.rigs[i].root); this.rigs[i] = this.newRig(e.who) } this.rigs[i].fall = 0; if (e.who === me) this.eyeY = 1.65 }
  }

  /** Kamera elhelyezése és minden mozgó tárgy frissítése. */
  update(dt: number, me: Soldier | null, ads: boolean, menuT: number) {
    const w = this.w, T = w.terrain, cam = this.cam
    this.time.value += dt; this.updateBroken(dt)
    const drone: Drone | null = me?.alive ? me.drone : null
    if (!drone && this.rest) { this.rest = false; this.grassAt.x = 1e9 }
    this.daylight(drone)
    let fov = 74
    if (me) {
      const r = this.rigs[me.id]
      if (drone) {
        cam.position.set(drone.pos.x, drone.pos.y + (drone.landed ? 0.45 : 0.05), drone.pos.z)
        if (drone.landed !== this.rest) { this.rest = drone.landed; this.grassAt.x = 1e9 }
        const side = drone.vel.x * Math.cos(drone.yaw) - drone.vel.z * Math.sin(drone.yaw)
        cam.rotation.set(drone.pitch, drone.yaw, clamp(-side * 0.014, -0.35, 0.35), 'YXZ'); fov = 92
      } else if (me.alive) {
        this.eyeY = lerp(this.eyeY, eyeH[me.stance], Math.min(1, dt * 9))
        this.bobT = me.step * 2.1
        const bk = me.bike; this.out = !!bk && this.tps && this.ads < 0.3
        const b = bk ? 0 : Math.min(1, me.speed / 5)
        cam.position.set(me.pos.x, me.pos.y + this.eyeY + Math.sin(this.bobT * 2) * 0.035 * b, me.pos.z)
        if (bk) { const j = Math.abs(bk.speed) / 20 * (T.roadGap(bk.pos.x, bk.pos.z) < 3 ? 0.5 : 1); cam.position.y += (bk.truck ? (armed(me) ? 0 : -0.14) : bk.driver === me ? -0.2 : 0.22) + Math.sin(this.time.value * 31) * 0.012 * j + Math.sin(this.time.value * 17) * 0.014 * j; if (!bk.truck && bk.driver !== me) { cam.position.x += Math.cos(bk.yaw) * 0.26; cam.position.z -= Math.sin(bk.yaw) * 0.26 } }
        // motorról leugorva a kép a mozgás irányába dől
        const lean = me.tumble > 0 ? Math.sin((1 - me.tumble / C.tumble.time) * Math.PI) : 0, sideways = me.dx * Math.cos(me.yaw) - me.dz * Math.sin(me.yaw)
        cam.rotation.set(me.pitch, me.yaw, Math.sin(this.bobT) * 0.006 * b - sideways * lean * 0.4 + (bk && !this.out ? bk.lean * 0.55 : 0), 'YXZ')
        if (this.out && bk) { // a jármű mögül, a tekintet irányában; fal vagy domb elé húzódik
          const o = { x: bk.pos.x, y: bk.pos.y + (bk.truck ? 2.5 : 1.75), z: bk.pos.z }, cp = Math.cos(me.pitch - 0.12), d = { x: Math.sin(me.yaw) * cp, y: -Math.sin(me.pitch - 0.12), z: Math.cos(me.yaw) * cp }, far = bk.truck ? 8.5 : 5, l = Math.max(1.2, Math.min(far, T.ray(o, d, far).t - 0.35))
          cam.position.set(o.x + d.x * l, o.y + d.y * l, o.z + d.z * l); cam.position.y = Math.max(cam.position.y, T.height(cam.position.x, cam.position.z) + 0.5)
        }
      } else {
        this.out = false; r.fall = Math.min(1, r.fall); const a = this.time.value * 0.15
        const x = me.pos.x + Math.sin(a) * 6, z = me.pos.z + Math.cos(a) * 6
        cam.position.lerp(new THREE.Vector3(x, Math.max(T.height(x, z) + 1.2, me.pos.y + 3.4), z), Math.min(1, dt * 3)); cam.lookAt(me.pos.x, me.pos.y + 0.4, me.pos.z)
      }
    } else {
      const a = menuT * 0.02, x = Math.sin(a) * 300, z = 62 + Math.sin(a * 1.7) * 20
      cam.position.set(x, lerp(cam.position.y || 20, T.height(x, z) + 13, menuT < 0.2 ? 1 : dt * 0.5), z)
      cam.rotation.set(-0.1, 0.5 + Math.sin(menuT * 0.05) * 0.25, 0, 'YXZ'); fov = 62
    }
    this.ads = lerp(this.ads, ads && me?.alive && me.mode === 'foot' && me.reload <= 0 ? 1 : 0, Math.min(1, dt * 11))
    fov -= this.ads * 32
    if (this.shake > 0.001) { cam.rotation.x += (Math.random() - 0.5) * this.shake * 0.09; cam.rotation.y += (Math.random() - 0.5) * this.shake * 0.09; this.shake *= Math.exp(-dt * 4) }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix() }
    // géppuska a kézben
    this.kick *= Math.exp(-dt * 18)
    const foot = !!me && me.alive && me.mode === 'foot'
    this.gun.visible = foot && armed(me) && !(me.bike && this.out)
    if (foot) {
      const k = this.ads, b = me.bike ? 0 : Math.min(1, me.speed / 5) * (1 - k * 0.8), run = me.speed > 4.8 && !me.bike ? 1 : 0, rl = me.reload > 0 ? Math.sin(Math.min(1, (WEAPONS[me.weapon].reload - me.reload) / 0.4, me.reload / 0.4) * 1.57) : 0
      this.gun.position.set(lerp(0.21, 0, k) + Math.cos(this.bobT) * 0.014 * b, lerp(-0.2, -0.185, k) + Math.sin(this.bobT * 2) * 0.012 * b - rl * 0.17, lerp(-0.46, -0.62, k) + this.kick * 0.045)
      this.gun.rotation.set(this.kick * 0.03 + rl * 0.5, run * 0.55, rl * 0.6)
      const wi = me.weapon, small = wi !== 3, dr = me.draw / WEAPONS[wi].draw, cook = me.cook ? Math.min(1, me.cook * 3) : 0
      if (this.held.geometry !== this.items[wi]) this.held.geometry = this.items[wi]!
      this.held.visible = wi !== 4 || me.mag[4] > 0; this.heldArms[0].visible = !small; this.heldArms[1].visible = small
      this.swing = Math.max(0, this.swing - dt * 4)
      if (small) { // kis tárgyak: egy kézben, közelebb a középhez
        this.gun.position.x += lerp(0.02, 0, k) + (wi === 1 ? -Math.sin(this.swing * 3.1) * 0.22 : 0) + cook * 0.06; this.gun.position.y += lerp(0.03, wi === 2 ? 0.123 : 0, k) + cook * 0.13; this.gun.position.z += (wi === 1 ? -Math.sin(this.swing * 3.1) * 0.18 : 0) - cook * 0.12 + (wi === 2 ? this.kick * 0.03 : 0)
        this.gun.rotation.x += (wi === 2 ? this.kick * 0.1 : 0) + (wi === 1 ? 0.25 : 0) + cook * 0.7; this.gun.rotation.y = run * 0.15 + (wi === 1 ? 0.35 + Math.sin(this.swing * 3.1) * 0.9 : 0)
      }
      this.gun.position.y -= dr * 0.28; this.gun.rotation.x -= dr * 0.7
      this.muzzle.position.z = wi === 2 ? -0.22 : -0.95
      this.muzzle.visible = this.kick > 0.6; this.muzzle.rotation.z = Math.random() * 6; this.muzzle.scale.setScalar(0.6 + Math.random() * 0.8)
    }
    // katonák
    w.soldiers.forEach((s, i) => {
      const r = this.rigs[i], far = Math.hypot(s.pos.x - cam.position.x, s.pos.z - cam.position.z) > 560
      r.root.visible = !far && !(s === me && s.alive && !drone && !(s.bike && this.out))
      if (!r.root.visible) return
      r.root.position.set(s.pos.x, s.pos.y, s.pos.z)
      if (s.bike && !armed(s)) r.root.rotation.y = s.bike.yaw; else if (s === me || r.root.rotation.y === 0) r.root.rotation.y = s.yaw; else r.root.rotation.y += angDiff(s.yaw, r.root.rotation.y) * Math.min(1, dt * 12)
      const k = Math.min(1, dt * 9), run = s.bike ? 0 : Math.min(1, s.speed / 5), sw = Math.sin(s.step * 2.1) * 0.75 * run, st = s.alive ? s.stance : 0, B = r.body
      r.fall = lerp(r.fall, s.alive ? 0 : 1, Math.min(1, dt * 6))
      this.pop[i] = lerp(this.pop[i], st, k)
      const c = clamp(this.pop[i], 0, 1), p = clamp(this.pop[i] - 1, 0, 1)
      B.rotation.x = -p * 1.5 - r.fall * -1.5; B.rotation.z = r.fall * 0.3; B.position.y = -c * 0.5 * (1 - p) + p * 0.2 + r.fall * 0.15; B.position.z = p * 0.85
      const bend = c * (1 - p)
      r.legL.rotation.x = sw * (1 - p * 0.6) + bend * 1.25; r.legR.rotation.x = -sw * (1 - p * 0.6) - bend * 0.55; r.legL.scale.y = 1 - bend * 0.42; r.legR.scale.y = 1 - bend * 0.3
      r.torso.rotation.x = -0.05 - run * 0.16 - bend * 0.12
      r.legL.rotation.z = r.legR.rotation.z = 0
      if (s.bike?.truck) { if (!armed(s)) { B.position.y = -0.28; r.legL.rotation.x = r.legR.rotation.x = 1.45; r.torso.rotation.x = 0.05 } }
      else if (s.bike) { // ülve: térd előre, láb a lábtartón
        B.position.y = -0.03; B.rotation.z = s.bike.lean; r.legL.rotation.x = r.legR.rotation.x = 0.75; r.legL.rotation.z = -0.32; r.legR.rotation.z = 0.32; r.legL.scale.y = r.legR.scale.y = 0.72; r.torso.rotation.x = s.bike.driver === s ? -0.32 : -0.05
      }      const flying = s.mode === 'drone'
      const gm = r.gun as THREE.Mesh; if (gm.geometry !== this.items[s.weapon]) gm.geometry = this.items[s.weapon]!
      r.gun.visible = !flying && armed(s); r.pad.visible = flying
      r.gun.rotation.x = p * 1.5 + (s.alive ? clamp(s.pitch, -0.8, 0.9) : 0); r.gun.position.y = 0.32 + p * 0.45
    })
    this.updateBikes(dt)
    // drónok
    const live = new Set<number>()
    for (const d of w.drones) {
      live.add(d.id)
      if (d.falling && Math.random() < dt * 40) this.fx.add(d.pos.x, d.pos.y, d.pos.z, 0, 0.8, 0, 1.4, 0.3, 1.5, 0x2a2724, 0.6)
      let r = this.drones.get(d.id)
      if (!r) { r = droneRig(d.team); this.scene.add(r.root); this.drones.set(d.id, r) }
      r.root.visible = d !== drone; r.root.position.set(d.pos.x, d.pos.y, d.pos.z); r.root.rotation.y = d.yaw
      for (const q of r.props) q.visible = !d.landed
      const f = -(d.vel.x * Math.sin(d.yaw) + d.vel.z * Math.cos(d.yaw)), q = d.vel.x * Math.cos(d.yaw) - d.vel.z * Math.sin(d.yaw)
      r.tilt.rotation.set(clamp(-f * 0.022, -0.8, 0.8), 0, clamp(-q * 0.03, -0.7, 0.7))
    }
    for (const [id, r] of this.drones) if (!live.has(id)) { this.scene.remove(r.root); this.drones.delete(id) }
    // kézigránátok
    const flyingNades = new Set<number>()
    for (const g of w.grenades) {
      flyingNades.add(g.id); let m = this.nades.get(g.id)
      if (!m) { m = new THREE.Mesh(this.items[4]!, mat); m.castShadow = true; m.scale.setScalar(1.5); this.scene.add(m); this.nades.set(g.id, m) }
      m.position.set(g.pos.x, g.pos.y, g.pos.z); const sp = Math.hypot(g.vel.x, g.vel.y, g.vel.z); m.rotation.x += sp * dt * 1.2; m.rotation.z += sp * dt * 0.8
      if (Math.random() < dt * 25) this.fx.add(g.pos.x, g.pos.y, g.pos.z, 0, 0.3, 0, 0.5, 0.08, 0.35, 0xb8b0a0, 0.4)
    }
    for (const [id, m] of this.nades) if (!flyingNades.has(id)) { this.scene.remove(m); this.nades.delete(id) }
    // zászlók
    w.flags.forEach((f, i) => {
      const v = this.flags[i], k = f.up ? 1 - f.progress : f.progress
      v.cloth.visible = k > 0.02; v.cloth.position.y = f.pos.y + 1 + k * 3.4
      ;(v.cloth.material as THREE.MeshStandardMaterial).color.set(TEAM[1 - f.home].color)
      v.ring.visible = Math.hypot(f.pos.x - cam.position.x, f.pos.z - cam.position.z) < 45
    })
    for (const t of this.tracers) if (t.life > 0 && (t.life -= dt) <= 0) t.m.visible = false
    this.flash.intensity *= Math.exp(-dt * 11)
    this.smokeT -= dt
    if (this.smokeT <= 0) { this.smokeT = 0.4; for (const s of this.smokes) if (Math.hypot(s.x - cam.position.x, s.z - cam.position.z) < 420) this.fx.add(s.x + Math.random(), s.y, s.z, 1.6 + Math.random(), 3.4, 0.6, 8, 1.2, 9, 0x2f2b27, 0.42) }
    this.updateRain(dt); this.fx.update(dt)
    const lod = this.thermal ? 0 : QUALITY[this.q].trees
    for (const t of this.trees) { const d = Math.hypot(t.x - cam.position.x, t.z - cam.position.z), near = d < lod; t.near.visible = near; t.m.visible = !near && d < 560 }
    this.updateGrass(); if (this.thermal) this.grass.visible = false
    const s = this.sky.material as THREE.ShaderMaterial, dir = s.uniforms.sun.value as THREE.Vector3
    this.sky.position.copy(cam.position)
    // az árnyék a kamera körül; lépésekben mozog, hogy ne vibráljon
    const g = T.height(cam.position.x, cam.position.z), hi = clamp((cam.position.y - g) / 40, 0, 1)
    const cx = Math.round((cam.position.x - Math.sin(cam.rotation.y) * 35 * (1 + hi)) / 4) * 4, cz = Math.round((cam.position.z - Math.cos(cam.rotation.y) * 35 * (1 + hi)) / 4) * 4
    this.sun.target.position.set(cx, T.height(cx, cz), cz); this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 160)
  }
  dispose() {
    document.getElementById('gl')!.style.filter = ''
    this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) { if (!this.rigs.some(r => r.root === o.parent)) m.geometry?.dispose(); (m as unknown as THREE.InstancedMesh).isInstancedMesh && (m as unknown as THREE.InstancedMesh).dispose() } })
    this.scene.clear(); this.sun.dispose()
  }
}
