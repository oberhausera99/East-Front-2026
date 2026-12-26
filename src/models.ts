import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TEAM, type Team } from './config.ts'

/** Egyszínű geometria csúcsszínnel, hogy minden egyetlen anyaggal rajzolható legyen. */
export function part(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  if (g.index) g = g.toNonIndexed()
  g.deleteAttribute('uv')
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
  g.translate(x, y, z)
  g.computeVertexNormals()
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}
export const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => part(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz)
export const cyl = (r0: number, r1: number, h: number, n: number, c: number, x = 0, y = 0, z = 0, rx = 0, rz = 0) => part(new THREE.CylinderGeometry(r0, r1, h, n), c, x, y, z, rx, 0, rz)
export const merge = (a: THREE.BufferGeometry[]) => mergeGeometries(a)!
export const mat = new THREE.MeshLambertMaterial({ vertexColors: true })

const UNI = [{ a: 0x5f6b4a, b: 0x47523a, v: 0x6e7250 }, { a: 0x6d6a4c, b: 0x50493a, v: 0x5a5b40 }]
const SKIN = 0xb98a68, GUNC = 0x43474c

export function gunGeo() {
  return merge([
    box(0.07, 0.11, 0.46, GUNC), cyl(0.017, 0.017, 0.62, 7, 0x53585e, 0, 0.02, -0.52, Math.PI / 2), cyl(0.026, 0.026, 0.1, 7, GUNC, 0, 0.02, -0.82, Math.PI / 2),
    box(0.055, 0.12, 0.3, 0x4d3b28, 0, -0.03, 0.36), box(0.045, 0.14, 0.06, 0x4d3b28, 0, -0.11, 0.12, 0.3), box(0.12, 0.15, 0.17, 0x4b5238, -0.05, -0.13, -0.07),
    box(0.03, 0.05, 0.2, GUNC, 0, 0.08, 0), box(0.012, 0.045, 0.012, GUNC, 0, 0.055, -0.74), box(0.014, 0.2, 0.014, GUNC, 0.05, -0.08, -0.68, 0, 0, 0.35), box(0.014, 0.2, 0.014, GUNC, -0.05, -0.08, -0.68, 0, 0, -0.35),
  ])
}

export const pistolGeo = () => merge([box(0.034, 0.05, 0.21, GUNC, 0, 0.03, -0.06), box(0.03, 0.025, 0.19, 0x2b2e32, 0, -0.005, -0.055), box(0.034, 0.13, 0.055, 0x2c2a28, 0, -0.07, 0.03, -0.2), box(0.008, 0.014, 0.01, 0xd8d0b8, 0, 0.062, -0.155), box(0.024, 0.014, 0.01, 0x15171a, 0, 0.062, 0.035)])
export const knifeGeo = () => merge([box(0.012, 0.035, 0.2, 0xb9bdc0, 0, 0.005, -0.17), box(0.012, 0.022, 0.05, 0xd5d8da, 0, 0.001, -0.285), box(0.03, 0.055, 0.015, 0x2b2e32, 0, 0, -0.065), box(0.026, 0.036, 0.12, 0x3b3026, 0, 0, 0)])
export const nadeGeo = () => merge([part(new THREE.IcosahedronGeometry(0.045, 1).scale(1, 1.25, 1), 0x4d5a35), cyl(0.016, 0.02, 0.035, 7, 0x8f8f86, 0, 0.065, 0), box(0.012, 0.075, 0.02, 0x9a9a90, 0.026, 0.045, 0, 0, 0, 0.25)])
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
  const leg = memo('leg' + team, () => merge([box(0.17, 0.46, 0.19, u.b, 0, -0.2, 0), box(0.15, 0.4, 0.17, u.b, 0, -0.6, 0.02), box(0.16, 0.13, 0.3, 0x2b241d, 0, -0.81, -0.04), box(0.15, 0.1, 0.05, 0x353a2a, 0, -0.42, -0.1)]))
  const legL = mesh(leg), legR = mesh(leg)
  legL.position.set(-0.11, 0.87, 0); legR.position.set(0.11, 0.87, 0)
  const torso = mesh(memo('torso' + team + op, () => merge([
    box(0.42, 0.56, 0.24, u.a, 0, 0.3, 0), box(0.46, 0.38, 0.32, u.v, 0, 0.33, 0), box(0.1, 0.13, 0.06, u.b, -0.13, 0.24, -0.18), box(0.1, 0.13, 0.06, u.b, 0, 0.24, -0.18), box(0.1, 0.13, 0.06, u.b, 0.13, 0.24, -0.18),
    box(0.34, 0.42, 0.18, op ? 0x3b4030 : u.b, 0, 0.32, 0.24), ...(op ? [cyl(0.008, 0.008, 0.8, 4, 0x111111, 0.12, 0.85, 0.26)] : [cyl(0.07, 0.07, 0.38, 7, 0x5b5a45, 0, 0.57, 0.24, 0, Math.PI / 2)]),
    box(0.13, 0.13, 0.13, SKIN, 0, 0.63, 0), part(new THREE.IcosahedronGeometry(0.115, 1), SKIN, 0, 0.75, -0.01), box(0.19, 0.08, 0.2, 0x3a3d2e, 0, 0.67, -0.01),
    part(new THREE.SphereGeometry(0.158, 9, 6, 0, 6.3, 0, 1.75), u.b, 0, 0.78, 0.01), box(0.2, 0.03, 0.1, u.b, 0, 0.79, -0.14),
    cyl(0.163, 0.163, 0.05, 9, tc, 0, 0.785, 0.01), box(0.26, 0.09, 0.02, tc, 0, 0.42, 0.335),
    ...(op ? [box(0.2, 0.1, 0.11, 0x15171a, 0, 0.755, -0.13)] : []),
    box(0.13, 0.32, 0.15, u.a, -0.27, 0.42, -0.02, 0.5), box(0.12, 0.32, 0.13, u.a, -0.2, 0.27, -0.24, 1.35, 0.3), box(0.13, 0.32, 0.15, u.a, 0.27, 0.42, -0.02, 0.3), box(0.12, 0.28, 0.13, u.a, 0.22, 0.27, -0.16, 1.3, -0.25),
    box(0.15, 0.075, 0.17, tc, -0.275, 0.46, -0.04, 0.5), box(0.15, 0.075, 0.17, tc, 0.275, 0.46, -0.03, 0.3), box(0.08, 0.08, 0.1, 0x2c2a24, -0.12, 0.28, -0.4), box(0.08, 0.08, 0.1, 0x2c2a24, 0.15, 0.26, -0.3),
  ])))
  torso.position.y = 0.88
  const gun = mesh(memo('gun', gunGeo)); gun.position.set(0.1, 0.32, -0.32); torso.add(gun)
  const pad = mesh(memo('pad', () => merge([box(0.24, 0.05, 0.14, 0x17191c), cyl(0.012, 0.012, 0.09, 5, 0x888888, -0.07, 0.05, 0), cyl(0.012, 0.012, 0.09, 5, 0x888888, 0.07, 0.05, 0), cyl(0.006, 0.006, 0.2, 4, 0x17191c, 0.09, 0.12, -0.05)])))
  pad.position.set(0.01, 0.3, -0.42); pad.visible = false; torso.add(pad)
  body.add(legL, legR, torso)
  return { root, body, legL, legR, torso, gun, pad, fall: 0 }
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
  const cone = (r: number, h: number, y: number, c: number) => part(jag(new THREE.ConeGeometry(r, h, 7, 1, true), 0.13), c, 0, y, 0)
  const blob = (r: number, x: number, y: number, z: number, c: number) => part(jag(new THREE.IcosahedronGeometry(r, 0), 0.12), c, x, y, z)
  return [
    merge([cyl(0.009, 0.02, 0.9, 5, 0x4a382a, 0, 0.45, 0), cone(0.2, 0.36, 0.4, 0x27392a), cone(0.165, 0.32, 0.58, 0x2f4430), cone(0.12, 0.28, 0.75, 0x384e35), cone(0.07, 0.2, 0.9, 0x42593b)]),
    merge([cyl(0.012, 0.022, 0.75, 5, 0xb9b3a4, 0, 0.36, 0), blob(0.2, 0, 0.6, 0, 0x8b7a35), blob(0.17, 0.12, 0.72, 0.05, 0xa58a3a), blob(0.16, -0.11, 0.74, -0.06, 0x77733a), blob(0.13, 0.01, 0.87, 0.02, 0xb0923f)]),
    merge([cyl(0.008, 0.028, 0.95, 5, 0x57504a, 0, 0.47, 0), cyl(0.004, 0.011, 0.34, 4, 0x57504a, 0.1, 0.62, 0, 0, -0.8), cyl(0.004, 0.011, 0.3, 4, 0x4d4640, -0.08, 0.72, 0.03, 0.3, 0.7), cyl(0.003, 0.008, 0.22, 4, 0x57504a, 0.02, 0.82, -0.07, -0.8, 0)]),
  ]
}
