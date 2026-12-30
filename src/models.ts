import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TEAM, type Team } from './config.ts'
import { K, detailed, leafAtlas } from './textures.ts'

/** A szín dönti el, milyen anyagú a felület (lásd textures.ts). Ami itt nincs, az sima. */
const KIND = new Map<number, number>()
const kind = (k: number, ...c: number[]) => { for (const q of c) KIND.set(q, k) }
kind(K.plaster, 0xa79c86, 0x8d8a7c, 0x9a7f66, 0xb3ab97, 0xa39e92)
kind(K.brick, 0x8b7f6d, 0x75604f, 0x6e5548)
kind(K.wood, 0x6b5236, 0x6f5a42, 0x574c3f, 0x4b3a2c, 0x4b3b2a, 0x4d3b28, 0x3b3026)
kind(K.tile, 0x5d4437, 0x4b4b4d, 0x6b4a39)
kind(K.metal, 0x43474c, 0x53585e, 0x2b2e32, 0xb9bdc0, 0xd5d8da, 0x15171a, 0x333333, 0x222222, 0x2b2e30, 0x1d1f22, 0x141517, 0x777b80, 0x8f8f86, 0x9a9a90, 0x35383c)
kind(K.rust, 0x4c372b, 0x352a24, 0x2a2320, 0x1d1816, 0x141110, 0x3a3532)
kind(K.burlap, 0x8c7f5f, 0x7e7355, 0x978a69, 0x5b5a45, 0x55603c, 0x3c452c, 0x4d5638)
kind(K.leaf, 0x2e3524, 0x363e29, 0x3e462d, 0x465032, 0x8b7a35, 0xa58a3a, 0x77733a, 0xb0923f)
kind(K.bark, 0x4a382a, 0xb9b3a4, 0x57504a, 0x4d4640)

/** Egyszínű geometria csúcsszínnel, hogy minden egyetlen anyaggal rajzolható legyen. */
export function part(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, soft = false) {
  if (g.index) g = g.toNonIndexed()
  g.deleteAttribute('uv')
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
  g.translate(x, y, z)
  if (!soft) g.computeVertexNormals()
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(n).fill(KIND.get(color) ?? 0), 1))
  return g
}
export const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => part(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz)
export const cyl = (r0: number, r1: number, h: number, n: number, c: number, x = 0, y = 0, z = 0, rx = 0, rz = 0) => part(new THREE.CylinderGeometry(r0, r1, h, n), c, x, y, z, rx, 0, rz)
export const merge = (a: THREE.BufferGeometry[]) => mergeGeometries(a)!
export const mat = detailed(new THREE.MeshStandardMaterial({ vertexColors: true }))
/** Lekerekített végű, elkeskenyedő tag két pont között (karok, lábak, ujjak). */
export function limb(a: number[], b: number[], r0: number, r1: number, c: number, n = 9) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(), pts: THREE.Vector2[] = []
  for (let i = 0; i <= 3; i++) { const t = (i / 3) * 1.57; pts.push(new THREE.Vector2(Math.max(1e-4, Math.sin(t) * r0), -Math.cos(t) * r0 * 0.7)) }
  pts.push(new THREE.Vector2(lerp(r0, r1, 0.5) * 1.05, l * 0.5))
  for (let i = 0; i <= 3; i++) { const t = (i / 3) * 1.57; pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * r1), l + Math.sin(t) * r1 * 0.7)) }
  const g = new THREE.LatheGeometry(pts, n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
  return part(g, c, A.x, A.y, A.z, 0, 0, 0, true)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Letört élű doboz: az éleken megcsillan a fény. */
export function bev(w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, e = 0.18) {
  const q = Math.min(w, h, d) * e, s = new THREE.Shape(), a = w / 2 - q, b = h / 2 - q
  s.moveTo(-a - q, -b); s.lineTo(-a, -b - q); s.lineTo(a, -b - q); s.lineTo(a + q, -b); s.lineTo(a + q, b); s.lineTo(a, b + q); s.lineTo(-a, b + q); s.lineTo(-a - q, b); s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: d - q * 2, bevelEnabled: true, bevelThickness: q, bevelSize: q * 0.001, bevelSegments: 1, steps: 1 }); g.translate(0, 0, -d / 2 + q)
  return part(g, c, x, y, z, rx, ry, rz)
}
const tube = (r: number, l: number, c: number, x: number, y: number, z: number, n = 12) => part(new THREE.CylinderGeometry(r, r, l, n), c, x, y, z, Math.PI / 2, 0, 0, true)

const UNI = [{ a: 0x6c705c, b: 0x55584a, v: 0x64664f }, { a: 0x77705a, b: 0x5c5447, v: 0x5d5a48 }]
const SKIN = 0xb98a68, GUNC = 0x43474c, BOOT = 0x2b241d
for (const u of UNI) kind(K.cloth, u.a, u.b, u.v)
kind(K.cloth, 0x3b4030, 0x353a2a, 0x3a3d2e, 0x5e604f, 0x343829)

const DK = 0x35383c, WD = 0x4d3b28, GRIP = 0x2c2a28
/** Hevederes géppuska: tok, gázcső, hűtött cső, tusa, lőszerdoboz hevederrel, villaláb, irányzék. */
export function gunGeo() {
  const belt = Array.from({ length: 7 }, (_, i) => part(new THREE.CylinderGeometry(0.0065, 0.0065, 0.05, 6), 0xb08a42, -0.045 - Math.sin(i * 0.3) * 0.035, 0.035 - i * 0.014, -0.07, Math.PI / 2, 0, 0, true))
  return merge([
    bev(0.066, 0.085, 0.44, GUNC, 0, 0, 0), bev(0.07, 0.03, 0.24, DK, 0, 0.056, 0.02), bev(0.05, 0.03, 0.3, DK, 0, -0.05, 0.02), bev(0.012, 0.022, 0.07, 0x777b80, 0.04, 0.012, 0.03),
    ...[-0.02, 0.02, 0.06, 0.1].map(z => box(0.058, 0.006, 0.012, 0x53585e, 0, 0.073, z)), bev(0.03, 0.026, 0.06, GUNC, 0, 0.08, -0.1), box(0.006, 0.02, 0.004, DK, -0.009, 0.1, -0.115), box(0.006, 0.02, 0.004, DK, 0.009, 0.1, -0.115),
    tube(0.0165, 0.5, 0x53585e, 0, 0.02, -0.46), tube(0.023, 0.2, DK, 0, 0.02, -0.32), ...[-0.26, -0.29, -0.32, -0.35, -0.38].map(z => tube(0.0265, 0.012, GUNC, 0, 0.02, z)), tube(0.011, 0.42, GUNC, 0, -0.022, -0.4), bev(0.03, 0.055, 0.035, DK, 0, 0, -0.6),
    part(new THREE.CylinderGeometry(0.0175, 0.029, 0.1, 12, 1), DK, 0, 0.02, -0.75, Math.PI / 2, 0, 0, true), box(0.009, 0.05, 0.012, DK, 0, 0.055, -0.665), box(0.032, 0.008, 0.012, DK, 0, 0.082, -0.665),
    bev(0.05, 0.045, 0.16, WD, 0, 0, 0.29), bev(0.046, 0.12, 0.13, WD, 0, -0.035, 0.43, 0.12), bev(0.046, 0.03, 0.17, WD, 0, -0.085, 0.34, 0.28), bev(0.05, 0.135, 0.018, GRIP, 0, -0.04, 0.505, 0.06),
    bev(0.036, 0.115, 0.048, GRIP, 0, -0.105, 0.155, 0.32), tube(0.004, 0.075, DK, 0, -0.1, 0.09, 6), box(0.008, 0.035, 0.006, DK, 0, -0.075, 0.095, -0.3),
    bev(0.1, 0.13, 0.17, 0x50523f, -0.05, -0.125, -0.06, 0, 0, 0, 0.08), bev(0.104, 0.02, 0.174, 0x45473a, -0.05, -0.062, -0.06), box(0.03, 0.05, 0.004, 0x2b2e32, -0.05, -0.12, 0.027), ...belt,
    limb([0.012, -0.01, -0.63], [0.075, -0.2, -0.58], 0.0065, 0.006, GUNC, 6), limb([-0.012, -0.01, -0.63], [-0.075, -0.2, -0.58], 0.0065, 0.006, GUNC, 6), bev(0.03, 0.008, 0.03, DK, 0.078, -0.2, -0.58), bev(0.03, 0.008, 0.03, DK, -0.078, -0.2, -0.58),
    limb([0, 0.07, -0.15], [0.03, 0.11, -0.2], 0.005, 0.005, DK, 5), limb([0.03, 0.11, -0.2], [0.03, 0.11, -0.29], 0.011, 0.011, WD, 7),
  ])
}
export const pistolGeo = () => merge([
  bev(0.031, 0.038, 0.205, GUNC, 0, 0.034, -0.06), ...[0, 1, 2, 3, 4].map(i => box(0.0325, 0.026, 0.003, DK, 0, 0.036, 0.012 + i * 0.007)), box(0.02, 0.004, 0.045, 0x15171a, 0.004, 0.0525, -0.055), bev(0.028, 0.022, 0.17, DK, 0, 0.004, -0.045), tube(0.0075, 0.02, 0x777b80, 0, 0.036, -0.165, 10),
  bev(0.031, 0.12, 0.052, GRIP, 0, -0.06, 0.03, -0.22), ...[0, 1, 2, 3, 4, 5].map(i => box(0.0335, 0.004, 0.036, 0x15171a, 0, -0.03 - i * 0.013, 0.02 + i * 0.003, -0.22)), bev(0.034, 0.01, 0.056, DK, 0, -0.122, 0.046, -0.22),
  box(0.007, 0.005, 0.05, DK, 0, -0.045, -0.032), box(0.007, 0.045, 0.005, DK, 0, -0.024, -0.056, 0.15), box(0.007, 0.026, 0.006, 0x777b80, 0, -0.02, -0.03, -0.25), box(0.005, 0.01, 0.01, 0xd8d0b8, 0, 0.0575, -0.15), box(0.007, 0.01, 0.008, 0x15171a, -0.008, 0.0575, 0.033), box(0.007, 0.01, 0.008, 0x15171a, 0.008, 0.0575, 0.033), box(0.01, 0.02, 0.012, DK, 0, 0.046, 0.05, -0.4)])
export const knifeGeo = () => {
  const s = new THREE.Shape(); s.moveTo(0, -0.017); s.lineTo(0.17, -0.017); s.quadraticCurveTo(0.225, -0.012, 0.25, 0.012); s.lineTo(0.19, 0.019); s.lineTo(0, 0.019); s.closePath()
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.0015, bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0035, bevelSegments: 1 })
  return merge([part(blade, 0xb9bdc0, 0.001, 0.003, -0.068, 0, Math.PI / 2), box(0.0075, 0.005, 0.12, 0x53585e, 0, 0.012, -0.14), bev(0.024, 0.06, 0.012, DK, 0, 0, -0.064), limb([0, 0, -0.05], [0, 0, 0.055], 0.0165, 0.0175, WD, 10), ...[-0.03, -0.005, 0.02].map(z => tube(0.0185, 0.006, DK, 0, 0, z, 10)), tube(0.02, 0.016, DK, 0, 0, 0.068, 10)])
}
export const nadeGeo = () => merge([
  part(new THREE.SphereGeometry(0.043, 14, 10).scale(1, 1.2, 1), 0x50553f, 0, 0, 0, 0, 0, 0, true), ...[-0.026, 0, 0.026].map(y => part(new THREE.TorusGeometry(0.043 * Math.sqrt(1 - (y / 0.055) ** 2), 0.0022, 5, 16), 0x3d4034, 0, y, 0, Math.PI / 2, 0, 0, true)),
  cyl(0.014, 0.018, 0.034, 10, 0x8f8f86, 0, 0.066, 0), cyl(0.011, 0.011, 0.016, 8, DK, 0, 0.088, 0), box(0.011, 0.085, 0.004, 0x9a9a90, 0.03, 0.048, 0, 0, 0, 0.3), box(0.03, 0.004, 0.012, 0x9a9a90, 0.008, 0.095, 0), part(new THREE.TorusGeometry(0.013, 0.0016, 5, 14), 0xb9bdc0, -0.026, 0.078, 0, 0, 0.5, 0, true)])
/** Kesztyűs kéz: tenyér és behajlított ujjak; f a fogás tengelye mentén előre néz. */
export function hand(x: number, y: number, z: number, side: number, roll = 0) {
  const G = 0x39362c, F = 0x2c2a24, g: THREE.BufferGeometry[] = [bev(0.04, 0.085, 0.075, G, 0.024 * side, 0, 0, 0, 0, 0, 0.35)]
  for (let i = 0; i < 4; i++) { const Y = 0.032 - i * 0.0215; g.push(limb([0.028 * side, Y, -0.03], [0.004 * side, Y, -0.047], 0.0115, 0.011, F, 7), limb([0.004 * side, Y, -0.047], [-0.026 * side, Y, -0.026], 0.011, 0.0095, F, 7)) }
  g.push(limb([0.018 * side, 0.036, 0.022], [-0.016 * side, 0.043, -0.012], 0.0135, 0.0105, F, 7))
  const q = merge(g); q.rotateZ(roll); q.translate(x, y, z); return q
}
/** Tárgyak geometriája az 1-4. billentyű sorrendjében. */
export const itemGeos = () => [null, knifeGeo(), pistolGeo(), gunGeo(), nadeGeo()] as (THREE.BufferGeometry | null)[]
export type Rig = { root: THREE.Group; body: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; torso: THREE.Object3D; gun: THREE.Object3D; pad: THREE.Object3D; fall: number }
const cache = new Map<string, THREE.BufferGeometry>()
const memo = (k: string, f: () => THREE.BufferGeometry) => { let g = cache.get(k); if (!g) cache.set(k, (g = f())); return g }

/** Alapállás: talpak az origóban, -z felé néz. */
export function soldierRig(team: Team, op: boolean): Rig {
  const u = UNI[team], tc = TEAM[team].color
  const mesh = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; return m }
  const root = new THREE.Group(), body = new THREE.Group()
  root.add(body)
  const leg = memo('leg' + team, () => merge([
    limb([0, 0.02, 0], [0.005, -0.4, -0.015], 0.098, 0.066, u.b), limb([0.005, -0.4, -0.015], [0, -0.74, 0.015], 0.068, 0.05, u.b), limb([0, -0.62, 0.012], [0, -0.8, 0.015], 0.06, 0.055, BOOT), limb([0, -0.825, 0.035], [0, -0.835, -0.145], 0.05, 0.043, BOOT), bev(0.1, 0.03, 0.27, 0x17130f, 0, -0.862, -0.045),
    part(new THREE.SphereGeometry(0.066, 9, 6).scale(1, 1.15, 0.6), 0x353a2a, 0.004, -0.4, -0.055, 0, 0, 0, true), bev(0.05, 0.13, 0.09, u.b, 0.095, -0.2, 0)]))
  const legL = mesh(leg), legR = mesh(leg)
  legL.position.set(-0.11, 0.87, 0); legR.position.set(0.11, 0.87, 0)
  const torso = mesh(memo('torso' + team + op, () => merge([
    part(new THREE.CylinderGeometry(0.19, 0.165, 0.3, 12).scale(1.06, 1, 0.68), u.a, 0, 0.42, 0, 0, 0, 0, true), part(new THREE.CylinderGeometry(0.165, 0.175, 0.3, 12).scale(1.05, 1, 0.7), u.a, 0, 0.13, 0, 0, 0, 0, true),
    bev(0.36, 0.36, 0.06, u.v, 0, 0.34, -0.125, 0.05, 0, 0, 0.3), bev(0.36, 0.4, 0.06, u.v, 0, 0.34, 0.125, 0, 0, 0, 0.3), bev(0.07, 0.24, 0.24, u.v, -0.175, 0.26, 0, 0, 0, 0, 0.3), bev(0.07, 0.24, 0.24, u.v, 0.175, 0.26, 0, 0, 0, 0, 0.3), bev(0.075, 0.05, 0.27, u.v, -0.115, 0.545, 0, 0, 0, 0.12), bev(0.075, 0.05, 0.27, u.v, 0.115, 0.545, 0, 0, 0, -0.12),
    ...[-0.115, 0, 0.115].flatMap(x => [bev(0.095, 0.15, 0.055, u.b, x, 0.22, -0.172, 0, 0, 0, 0.25), bev(0.099, 0.045, 0.062, u.v, x, 0.285, -0.172)]), part(new THREE.TorusGeometry(0.17, 0.022, 6, 16).scale(1.08, 0.74, 1.4), 0x3a3428, 0, 0.03, 0, Math.PI / 2, 0, 0, true),
    bev(0.33, 0.4, 0.16, op ? 0x3b4030 : u.b, 0, 0.34, 0.235, 0, 0, 0, 0.3), bev(0.26, 0.16, 0.06, op ? 0x343829 : u.v, 0, 0.25, 0.33, 0, 0, 0, 0.3), ...(op ? [cyl(0.006, 0.006, 0.85, 5, 0x111111, 0.12, 0.85, 0.26), cyl(0.012, 0.012, 0.12, 6, 0x111111, -0.12, 0.6, 0.26)] : [limb([-0.17, 0.585, 0.235], [0.17, 0.585, 0.235], 0.062, 0.062, 0x5b5a45, 10)]),
    limb([0, 0.55, 0.01], [0, 0.68, -0.005], 0.062, 0.056, SKIN, 10), part(new THREE.SphereGeometry(0.1, 14, 11).scale(0.88, 1.16, 1), SKIN, 0, 0.752, -0.012, 0, 0, 0, true), part(new THREE.SphereGeometry(0.104, 12, 6, 0, 6.3, 1.75, 1.4).scale(0.9, 1.08, 1.02), 0x3a3d2e, 0, 0.748, -0.012, 0, 0, 0, true), part(new THREE.ConeGeometry(0.014, 0.035, 6), SKIN, 0, 0.755, -0.112, -0.5, 0, 0, true), box(0.02, 0.009, 0.006, 0x1a1512, -0.032, 0.772, -0.103), box(0.02, 0.009, 0.006, 0x1a1512, 0.032, 0.772, -0.103),
    part(new THREE.SphereGeometry(0.138, 18, 9, 0, 6.3, 0, 1.62).scale(0.95, 0.98, 1.08), u.v, 0, 0.782, 0.005, 0, 0, 0, true), part(new THREE.CylinderGeometry(0.14, 0.152, 0.025, 18, 1, true).scale(0.95, 1, 1.1), u.b, 0, 0.775, 0.003, -0.06, 0, 0, true), limb([-0.115, 0.76, 0], [-0.04, 0.655, -0.07], 0.007, 0.007, 0x2b241d, 5), limb([0.115, 0.76, 0], [0.04, 0.655, -0.07], 0.007, 0.007, 0x2b241d, 5),
    part(new THREE.CylinderGeometry(0.141, 0.144, 0.038, 18, 1, true).scale(0.96, 1, 1.09), tc, 0, 0.812, 0.005, 0, 0, 0, true), box(0.26, 0.08, 0.012, tc, 0, 0.44, 0.318),
    ...(op ? [bev(0.18, 0.09, 0.1, 0x15171a, 0, 0.765, -0.13, 0, 0, 0, 0.3), box(0.15, 0.012, 0.01, 0x30343a, 0, 0.79, -0.182)] : []),
    limb([-0.215, 0.5, 0], [-0.275, 0.25, -0.05], 0.072, 0.056, u.a), limb([-0.275, 0.25, -0.05], [-0.125, 0.275, -0.37], 0.056, 0.042, u.a), limb([0.215, 0.5, 0], [0.285, 0.24, 0.01], 0.072, 0.056, u.a), limb([0.285, 0.24, 0.01], [0.16, 0.255, -0.27], 0.056, 0.042, u.a),
    part(new THREE.CylinderGeometry(0.077, 0.073, 0.07, 12, 1, true), tc, -0.231, 0.435, -0.013, 0.2, 0, -0.23, true), part(new THREE.CylinderGeometry(0.077, 0.073, 0.07, 12, 1, true), tc, 0.232, 0.435, 0.002, 0, 0, 0.26, true), limb([-0.14, 0.275, -0.355], [-0.1, 0.285, -0.44], 0.042, 0.036, 0x2c2a24), limb([0.165, 0.255, -0.26], [0.135, 0.255, -0.33], 0.042, 0.037, 0x2c2a24),
  ])))
  torso.position.y = 0.88
  const gun = mesh(memo('gun', gunGeo)); gun.position.set(0.1, 0.32, -0.32); torso.add(gun)
  const pad = mesh(memo('pad', () => merge([box(0.24, 0.05, 0.14, 0x17191c), cyl(0.012, 0.012, 0.09, 5, 0x888888, -0.07, 0.05, 0), cyl(0.012, 0.012, 0.09, 5, 0x888888, 0.07, 0.05, 0), cyl(0.006, 0.006, 0.2, 4, 0x17191c, 0.09, 0.12, -0.05)])))
  pad.position.set(0.01, 0.3, -0.42); pad.visible = false; torso.add(pad)
  body.add(legL, legR, torso)
  return { root, body, legL, legR, torso, gun, pad, fall: 0 }
}

export type BikeRig = { root: THREE.Group; lean: THREE.Group; fork: THREE.Group; wheels: THREE.Object3D[]; body: THREE.Mesh; burnt: boolean; steer?: THREE.Object3D[] }
const wheelGeo = (c: number) => merge([part(new THREE.TorusGeometry(0.29, 0.055, 8, 24).rotateY(Math.PI / 2), 0x17191c, 0, 0, 0, 0, 0, 0, true), part(new THREE.TorusGeometry(0.235, 0.012, 5, 22).rotateY(Math.PI / 2), c, 0, 0, 0, 0, 0, 0, true), cyl(0.05, 0.05, 0.13, 10, c, 0, 0, 0, 0, Math.PI / 2),
  ...Array.from({ length: 9 }, (_, i) => cyl(0.004, 0.004, 0.47, 4, c, 0, 0, 0, i * Math.PI / 9)), ...Array.from({ length: 16 }, (_, i) => { const a = i * Math.PI / 8; return box(0.1, 0.025, 0.045, 0x17191c, 0, Math.sin(a) * 0.338, Math.cos(a) * 0.338, -a + Math.PI / 2) })])
/** Terepmotor; a két kerék érintkezési pontja között van az origó, -z felé néz. burnt: kiégett roncs. */
export function bikeRig(burnt = false): BikeRig {
  const root = new THREE.Group(), lean = new THREE.Group(), fork = new THREE.Group(); root.add(lean)
  const P = burnt ? 0x2a2320 : 0x55603c, M = burnt ? 0x352a24 : 0x43474c, Q = burnt ? 0x1d1816 : 0x8f8f86, T = burnt ? 0x141110 : 0x2c2a28
  const mesh = (k: string, f: () => THREE.BufferGeometry) => { const m = new THREE.Mesh(memo(k + burnt, f), mat); m.castShadow = true; return m }
  const body = mesh('bike', () => merge([
    bev(0.2, 0.3, 0.3, M, 0, 0.44, -0.05), cyl(0.075, 0.085, 0.2, 10, M, 0, 0.66, -0.12, -0.25), ...[0, 1, 2, 3].map(i => box(0.2, 0.012, 0.19, Q, 0, 0.6 + i * 0.042, -0.11 - i * 0.008, -0.25)), cyl(0.09, 0.09, 0.24, 14, Q, 0, 0.42, 0.04, 0, Math.PI / 2),
    limb([0, 0.93, -0.5], [0, 0.4, -0.22], 0.026, 0.026, P, 8), limb([0, 0.93, -0.48], [0, 0.84, 0.05], 0.028, 0.024, P, 8), limb([0, 0.84, 0.05], [0, 0.42, 0.2], 0.024, 0.024, P, 8), limb([0.09, 0.8, 0.3], [0.09, 0.42, 0.16], 0.016, 0.016, P, 6), limb([-0.09, 0.8, 0.3], [-0.09, 0.42, 0.16], 0.016, 0.016, P, 6),
    part(new THREE.SphereGeometry(0.17, 16, 10).scale(0.85, 0.75, 1.5), P, 0, 0.9, -0.2, 0.12, 0, 0, true), cyl(0.03, 0.03, 0.02, 10, Q, 0, 1.03, -0.24), bev(0.24, 0.1, 0.86, T, 0, 0.87, 0.42, 0.02, 0, 0, 0.35), bev(0.18, 0.03, 0.5, P, 0, 0.79, 0.72, 0.2),
    limb([0.1, 0.36, 0.16], [0.1, 0.34, 0.68], 0.022, 0.018, M, 7), limb([-0.1, 0.36, 0.16], [-0.1, 0.34, 0.68], 0.022, 0.018, M, 7), limb([0.12, 0.76, 0.5], [0.12, 0.38, 0.62], 0.028, 0.02, Q, 8), limb([-0.12, 0.76, 0.5], [-0.12, 0.38, 0.62], 0.028, 0.02, Q, 8),
    limb([0.11, 0.6, -0.2], [0.16, 0.34, 0.02], 0.022, 0.026, Q, 8), limb([0.16, 0.34, 0.02], [0.17, 0.5, 0.78], 0.04, 0.05, Q, 10), box(0.5, 0.025, 0.05, M, 0, 0.32, 0.08), box(0.46, 0.022, 0.04, M, 0, 0.4, 0.46), bev(0.1, 0.24, 0.32, 0x5b5a45, -0.2, 0.68, 0.7, 0, 0, 0, 0.25), box(0.09, 0.05, 0.03, 0x7a2018, 0, 0.8, 0.98), box(0.17, 0.12, 0.01, Q, 0, 0.7, 0.99, 0.2)]))
  const front = mesh('bikeF', () => merge([
    limb([0.085, 0.42, -0.06], [0.085, -0.33, -0.31], 0.024, 0.021, Q, 8), limb([-0.085, 0.42, -0.06], [-0.085, -0.33, -0.31], 0.024, 0.021, Q, 8), box(0.24, 0.03, 0.08, M, 0, 0.41, -0.05), box(0.22, 0.03, 0.07, M, 0, 0.24, -0.11),
    limb([0, 0.45, -0.04], [0.2, 0.5, 0], 0.013, 0.013, M, 7), limb([0, 0.45, -0.04], [-0.2, 0.5, 0], 0.013, 0.013, M, 7), limb([0.2, 0.5, 0], [0.4, 0.49, 0.08], 0.013, 0.013, M, 7), limb([-0.2, 0.5, 0], [-0.4, 0.49, 0.08], 0.013, 0.013, M, 7), limb([0.28, 0.5, 0.03], [0.41, 0.49, 0.085], 0.021, 0.021, T, 9), limb([-0.28, 0.5, 0.03], [-0.41, 0.49, 0.085], 0.021, 0.021, T, 9),
    limb([0.26, 0.5, -0.02], [0.4, 0.48, 0.02], 0.006, 0.006, Q, 5), limb([-0.26, 0.5, -0.02], [-0.4, 0.48, 0.02], 0.006, 0.006, Q, 5), limb([0.2, 0.5, 0], [0.26, 0.68, -0.02], 0.005, 0.005, M, 5), limb([-0.2, 0.5, 0], [-0.26, 0.68, -0.02], 0.005, 0.005, M, 5), cyl(0.055, 0.055, 0.012, 12, Q, 0.27, 0.7, -0.02, Math.PI / 2), cyl(0.055, 0.055, 0.012, 12, Q, -0.27, 0.7, -0.02, Math.PI / 2),
    cyl(0.1, 0.075, 0.12, 14, M, 0, 0.33, -0.2, Math.PI / 2), cyl(0.088, 0.088, 0.015, 14, burnt ? 0x141110 : 0xd5d8da, 0, 0.33, -0.265, Math.PI / 2), cyl(0.045, 0.045, 0.04, 12, 0x15171a, 0, 0.47, -0.1, 0.5),
    part(new THREE.CylinderGeometry(0.4, 0.4, 0.13, 14, 1, true, -0.75, 1.5).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), P, 0, -0.33, -0.31)]))
  fork.position.set(0, 0.67, -0.4); fork.add(front)
  const w1 = mesh('bikeW', () => wheelGeo(Q)), w2 = mesh('bikeW', () => wheelGeo(Q)); w1.position.set(0, -0.33, -0.31); fork.add(w1); w2.position.set(0, 0.34, 0.68)
  lean.add(body, fork, w2)
  return { root, lean, fork, wheels: [w1, w2], body, burnt }
}

/** Platós kisteherautó; origó a talajon, középen, -z felé néz. A plató padlója 0,98 m magasan van. */
export function truckRig(burnt = false): BikeRig {
  const root = new THREE.Group(), lean = new THREE.Group(), fork = new THREE.Group(); root.add(lean)
  const P = burnt ? 0x2b2421 : 0x5d6646, D = burnt ? 0x211b18 : 0x474e36, M = burnt ? 0x332822 : 0x2b2d2f, W = burnt ? 0x1c1715 : 0x7a6a50, Q = burnt ? 0x241d1a : 0x8d8f88
  const mesh = (k: string, f: () => THREE.BufferGeometry) => { const m = new THREE.Mesh(memo(k + burnt, f), mat); m.castShadow = m.receiveShadow = true; return m }
  const two = (f: (s: number) => THREE.BufferGeometry[]) => [...f(1), ...f(-1)]
  const body = mesh('truck', () => merge([
    ...two(s => [box(0.12, 0.16, 4.7, M, s * 0.42, 0.56, 0.05)]), box(1.5, 0.1, 0.12, M, 0, 0.36, -1.5), box(1.5, 0.1, 0.12, M, 0, 0.36, 1.55), // alváz, tengelyek
    bev(1.5, 0.42, 1.25, P, 0, 0.98, -1.78), bev(1.36, 0.06, 1.1, D, 0, 1.2, -1.78), box(1.25, 0.34, 0.05, M, 0, 0.95, -2.42), ...[-0.4, -0.2, 0, 0.2, 0.4].map(x => box(0.03, 0.32, 0.03, Q, x, 0.95, -2.45)), box(1.95, 0.16, 0.12, M, 0, 0.6, -2.5), // motorháztető, hűtőrács, lökhárító
    ...two(s => [cyl(0.1, 0.1, 0.05, 14, burnt ? 0x141110 : 0xdfe2dc, s * 0.6, 1.0, -2.44, Math.PI / 2), bev(0.36, 0.1, 1.0, D, s * 0.84, 0.98, -1.5), box(0.05, 0.12, 0.7, D, s * 0.99, 0.9, -1.5)]),
    box(1.7, 0.08, 1.35, D, 0, 0.62, -0.45), box(1.7, 1.0, 0.05, P, 0, 1.12, 0.24), box(1.7, 0.4, 0.05, P, 0, 0.92, -1.12), box(1.78, 0.06, 1.42, P, 0, 2.08, -0.45), box(1.7, 0.1, 0.05, P, 0, 2.0, 0.24), // fülke
    ...two(s => [box(0.05, 0.62, 1.32, P, s * 0.86, 0.93, -0.45), box(0.05, 0.86, 0.06, P, s * 0.85, 1.65, 0.22), limb([s * 0.84, 1.22, -1.12], [s * 0.82, 2.06, -0.98], 0.03, 0.03, P, 6), box(0.03, 0.03, 0.14, Q, s * 0.9, 1.12, -0.05), box(0.05, 0.2, 0.13, M, s * 1.02, 1.42, -1.0), box(0.16, 0.02, 0.02, M, s * 0.93, 1.42, -1.0), bev(0.62, 0.14, 0.52, M, s * 0.42, 0.78, -0.22), bev(0.62, 0.62, 0.12, M, s * 0.42, 1.12, 0.1, -0.12)]),
    box(1.6, 0.16, 0.2, M, 0, 1.22, -0.98), // műszerfal
    box(1.96, 0.06, 2.3, W, 0, 0.95, 1.42), ...[-0.72, -0.36, 0, 0.36, 0.72].map(x => box(0.02, 0.012, 2.26, D, x, 0.985, 1.42)), ...two(s => [box(0.05, 0.38, 2.3, P, s * 0.96, 1.15, 1.42), box(0.07, 0.05, 2.32, D, s * 0.96, 1.36, 1.42), box(0.2, 0.05, 0.8, D, s * 0.88, 0.84, 1.55)]), box(1.92, 0.38, 0.05, P, 0, 1.15, 0.3), box(1.92, 0.38, 0.05, P, 0, 1.15, 2.55), // plató
    ...two(s => [limb([s * 0.9, 1.3, 0.34], [s * 0.9, 1.98, 0.34], 0.028, 0.028, M, 7), box(0.12, 0.08, 0.02, 0x7a2018, s * 0.8, 0.8, 2.58)]), limb([-0.9, 1.98, 0.34], [0.9, 1.98, 0.34], 0.028, 0.028, M, 7), box(1.9, 0.12, 0.1, M, 0, 0.62, 2.5)]))
  const glass = mesh('truckG', () => merge([...two(s => [limb([s * 0.6, 1.24, -1.08], [s * 0.25, 1.32, -1.1], 0.008, 0.008, 0x15171a, 4)]), box(0.5, 0.36, 0.02, M, 0.55, 0.0, 2.6)].slice(0, 2)))
  const sw = mesh('truckS', () => part(new THREE.TorusGeometry(0.19, 0.018, 8, 22), 0x17191c, 0, 0, 0, 0, 0, 0, true)); fork.position.set(-0.42, 1.27, -0.76); fork.rotation.x = -0.9; fork.add(sw)
  const wheel = () => mesh('truckW', () => merge([part(new THREE.TorusGeometry(0.3, 0.115, 10, 24).rotateY(Math.PI / 2).scale(1.05, 1, 1), 0x17191c, 0, 0, 0, 0, 0, 0, true), cyl(0.21, 0.21, 0.16, 16, D, 0, 0, 0, 0, Math.PI / 2), cyl(0.07, 0.07, 0.2, 10, Q, 0, 0, 0, 0, Math.PI / 2), ...Array.from({ length: 5 }, (_, i) => box(0.18, 0.05, 0.05, M, 0, Math.sin(i * 1.257) * 0.13, Math.cos(i * 1.257) * 0.13))]))
  const wheels: THREE.Object3D[] = [], steer: THREE.Object3D[] = []
  for (const [x, z] of [[-0.84, -1.5], [0.84, -1.5], [-0.84, 1.55], [0.84, 1.55]]) { const g = new THREE.Group(), q = wheel(); g.position.set(x, 0.4, z); g.add(q); lean.add(g); wheels.push(q); if (z < 0) steer.push(g) }
  lean.add(body, glass, fork)
  return { root, lean, fork, wheels, body, burnt, steer }
}

export type DroneRig = { root: THREE.Group; tilt: THREE.Group; props: THREE.Object3D[] }
const propMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
const propGeo = new THREE.CircleGeometry(0.17, 10).rotateX(-Math.PI / 2)
export function droneRig(team: Team): DroneRig {
  const root = new THREE.Group(), tilt = new THREE.Group()
  root.add(tilt)
  const g = memo('drone' + team, () => merge([
    box(0.14, 0.06, 0.32, 0x1d1f22), box(0.62, 0.025, 0.05, 0x141517, 0, 0, 0, 0, 0.8), box(0.62, 0.025, 0.05, 0x141517, 0, 0, 0, 0, -0.8), box(0.09, 0.07, 0.2, TEAM[team].color, 0, 0.065, 0.03), box(0.07, 0.07, 0.05, 0x050607, 0, 0.02, -0.18),
    cyl(0.055, 0.055, 0.3, 8, 0x59603c, 0, -0.075, -0.03, Math.PI / 2), cyl(0.012, 0.055, 0.14, 8, 0xa27a35, 0, -0.075, -0.25, -Math.PI / 2),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => cyl(0.028, 0.028, 0.06, 7, 0x777b80, a * 0.215, 0.03, b * 0.22)),
  ]))
  const m = new THREE.Mesh(g, mat); m.castShadow = true; tilt.add(m)
  const props = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => { const p = new THREE.Mesh(propGeo, propMat); p.position.set(a * 0.215, 0.07, b * 0.22); tilt.add(p); return p })
  root.scale.setScalar(1.35)
  return { root, tilt, props }
}

/** 0 = fenyő, 1 = lombos, 2 = kiszáradt fa; egységnyi magasságúak. */
export function treeGeos(): THREE.BufferGeometry[] {
  const jag = (g: THREE.BufferGeometry, k: number) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const s = 1 + Math.sin(p.getX(i) * 91 + p.getY(i) * 57 + p.getZ(i) * 73) * k; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s) } return g }
  const cone = (r: number, h: number, y: number, c: number) => part(jag(new THREE.ConeGeometry(r, h, 9, 1, true), 0.13), c, 0, y, 0, 0, 0, 0, true)
  const blob = (r: number, x: number, y: number, z: number, c: number) => part(jag(new THREE.IcosahedronGeometry(r, 1), 0.1), c, x, y, z, 0, 0, 0, true)
  return [
    merge([cyl(0.009, 0.02, 0.9, 5, 0x4a382a, 0, 0.45, 0), cone(0.2, 0.36, 0.4, 0x2e3524), cone(0.165, 0.32, 0.58, 0x363e29), cone(0.12, 0.28, 0.75, 0x3e462d), cone(0.07, 0.2, 0.9, 0x465032)]),
    merge([cyl(0.012, 0.022, 0.75, 5, 0xb9b3a4, 0, 0.36, 0), blob(0.2, 0, 0.6, 0, 0x8b7a35), blob(0.17, 0.12, 0.72, 0.05, 0xa58a3a), blob(0.16, -0.11, 0.74, -0.06, 0x77733a), blob(0.13, 0.01, 0.87, 0.02, 0xb0923f)]),
    merge([cyl(0.008, 0.028, 0.95, 5, 0x57504a, 0, 0.47, 0), cyl(0.004, 0.011, 0.34, 4, 0x57504a, 0.1, 0.62, 0, 0, -0.8), cyl(0.004, 0.011, 0.3, 4, 0x4d4640, -0.08, 0.72, 0.03, 0.3, 0.7), cyl(0.003, 0.008, 0.22, 4, 0x57504a, 0.02, 0.82, -0.07, -0.8, 0)]),
  ]
}

// ---- közeli fák levélkártyákból ----
type Card = { p: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; n: THREE.Vector3; c: THREE.Color; cell: number }
function cards(list: Card[], wood: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], co: number[] = []
  for (const q of list) for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
    pos.push(q.p.x + q.u.x * a + q.v.x * b, q.p.y + q.u.y * a + q.v.y * b, q.p.z + q.u.z * a + q.v.z * b); nor.push(q.n.x, q.n.y, q.n.z); uv.push((q.cell + 0.5 + a * 0.49) / 3, 0.01 + b * 0.98); co.push(q.c.r, q.c.g, q.c.b)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  for (const w of wood) { // kéreg: körben és felfelé tekerve
    const p = w.attributes.position, t = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { t[i * 2] = (0.04 + 0.92 * Math.abs(Math.atan2(p.getZ(i), p.getX(i)) / Math.PI)) / 3; t[i * 2 + 1] = clamp01(p.getY(i)) } w.setAttribute('uv', new THREE.BufferAttribute(t, 2)); w.deleteAttribute('aK')
  }
  return merge([g, ...wood])
}
const clamp01 = (v: number) => Math.min(0.99, Math.max(0.01, v))
export function leafyGeos(): THREE.BufferGeometry[] {
  let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), up = V(0, 1, 0)
  const pine: Card[] = [], leafy: Card[] = [], bare: THREE.BufferGeometry[] = []
  for (let k = 0; k < 13; k++) { const y = 0.2 + k * 0.058, r = 0.215 * Math.pow(1 - k / 14.5, 0.85), n = k < 9 ? 7 : 5; for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + k * 1.3 + R() * 0.4, d = V(Math.cos(a), 0, Math.sin(a)), l = r * (0.9 + R() * 0.3), t = V(-d.z, 0, d.x), out = d.clone().multiplyScalar(l).addScaledVector(up, l * (0.12 - 0.42 * (1 - k / 13)))
    const dark = 0.75 + (k / 13) * 0.6 + R() * 0.2; pine.push({ p: V(0, y + R() * 0.02, 0), u: t.multiplyScalar(l * 0.46).addScaledVector(up, (R() - 0.5) * l * 0.35), v: out, n: d.clone().multiplyScalar(0.75).add(up).normalize(), c: new THREE.Color(0.075, 0.09, 0.042).multiplyScalar(dark), cell: 2 }) } }
  for (let i = 0; i < 4; i++) { const a = i * 1.57, d = V(Math.cos(a), 0, Math.sin(a)); pine.push({ p: V(0, 0.86, 0), u: d.clone().multiplyScalar(0.035), v: V(0, 0.15, 0), n: d.add(up).normalize(), c: new THREE.Color(0.12, 0.15, 0.07), cell: 2 }) }
  for (const [x, y, z, r] of [[0, 0.6, 0, 0.2], [0.12, 0.72, 0.05, 0.17], [-0.11, 0.74, -0.06, 0.16], [0.01, 0.87, 0.02, 0.13], [-0.06, 0.62, 0.12, 0.15], [0.05, 0.6, -0.13, 0.15]]) for (let i = 0; i < 13; i++) {
    const a = R() * 6.28, h = R() * 2 - 1, q = Math.sqrt(1 - h * h), n = V(Math.cos(a) * q, h, Math.sin(a) * q), t = V(R() - 0.5, R() - 0.5, R() - 0.5).cross(n).normalize(), w = n.clone().cross(t).addScaledVector(n, (R() - 0.5) * 0.9).normalize(), S = 0.062 + R() * 0.03, c = V(x, y, z).addScaledVector(n, r * (0.35 + R() * 0.55))
    const m = R(), col = new THREE.Color(lerp(0.27, 0.36, m), lerp(0.2, 0.2, m), 0.065).lerp(new THREE.Color(0.2, 0.22, 0.06), R() * 0.6).multiplyScalar(0.72 + clamp01(c.y - 0.4) * 0.9)
    leafy.push({ p: c.clone().addScaledVector(w, -S), u: t.multiplyScalar(S), v: w.multiplyScalar(S * 2), n: c.clone().sub(V(0, 0.62, 0)).normalize().multiplyScalar(0.8).add(up).normalize(), c: col, cell: 1 })
  }
  const B = 0x8a8072, stem = (h: number, r: number, c: number) => part(new THREE.CylinderGeometry(r * 0.3, r, h, 8, 5), c, 0, h / 2, 0, 0, 0, 0, true)
  bare.push(stem(0.95, 0.027, 0x6d655c)); for (let i = 0; i < 13; i++) { const y = 0.36 + i * 0.045, a = i * 2.4, l = 0.24 * (1.25 - y), e = [Math.cos(a) * l, y + l * (0.35 + R() * 0.4), Math.sin(a) * l]; bare.push(limb([0, y, 0], e, 0.009 * (1.3 - y), 0.002, 0x6d655c, 5)); for (const k of [-0.6, 0.6]) bare.push(limb([e[0] * 0.55, y + (e[1] - y) * 0.55, e[2] * 0.55], [e[0] * 0.75 + Math.cos(a + k) * l * 0.4, e[1] + l * 0.25, e[2] * 0.75 + Math.sin(a + k) * l * 0.4], 0.0035, 0.001, 0x6d655c, 4)) }
  return [cards(pine, [stem(0.95, 0.02, 0x5b4636)]), cards(leafy, [stem(0.82, 0.022, 0xc9c3b5), ...[[0.12, 0.72, 0.05], [-0.11, 0.74, -0.06], [-0.06, 0.62, 0.12], [0.05, 0.6, -0.13]].map(e => limb([0, 0.4, 0], e, 0.009, 0.004, B, 5))]), cards([], bare)]
}
/** Lombanyag: hajladozik a szélben, és hátulról átsüt rajta a nap. */
export function leafMat(time: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: leafAtlas(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85 })
  m.onBeforeCompile = s => {
    s.uniforms.uT = time
    s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {float f=instanceMatrix[3].x*.13+instanceMatrix[3].z*.17,b=position.y*position.y*.012;transformed.x+=(sin(uT*1.1+f)+.4*sin(uT*2.7+f*3.+position.x*20.))*b;transformed.z+=cos(uT*.9+f*1.7)*b*.7;if(uv.x>.334)transformed.y+=sin(uT*3.3+position.x*40.+position.z*31.+f)*.0025;}
      #endif`)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.75;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
  }
  return m
}
