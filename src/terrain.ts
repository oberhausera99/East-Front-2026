import { C } from './config.ts'

export type V3 = { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z })
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const dist2 = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z)

export function rng(seed: number) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Tree = { x: number; y: number; z: number; r: number; h: number; cr: number; c0: number; kind: 0 | 1 | 2; rot: number }
export type BoxKind = 'house' | 'wall' | 'sandbag' | 'wreck'
export type Box = { x: number; z: number; y0: number; y1: number; hw: number; hd: number; kind: BoxKind }
export type Post = { x: number; y: number; z: number; team: 0 | 1 }

const CELL = 4, HASH = 8
const X0 = -520, Z0 = -960, NX = 261, NZ = 481

export class Terrain {
  seed: number
  cell = CELL; x0 = X0; z0 = Z0; nx = NX; nz = NZ
  h = new Float32Array(NX * NZ)
  marsh = new Float32Array(NX * NZ)
  forest = new Float32Array(NX * NZ)
  dirt = new Float32Array(NX * NZ)
  trees: Tree[] = []
  boxes: Box[] = []
  posts: Post[] = []
  private hash = new Map<number, number[]>()
  private stamp: Int32Array
  private stampN = 0

  constructor(seed: number) {
    this.seed = seed
    const r = rng(seed)
    // A pálya középpontosan szimmetrikus (x,z) -> (-x,-z), hogy a két csapat esélye egyenlő legyen.
    const f = (x: number, z: number) => {
      const w = smooth(-50, 50, z)
      const a = w > 0 ? this.raw(x, z) : null, b = w < 1 ? this.raw(-x, -z) : null
      if (!a) return b!
      if (!b) return a
      return a.map((v, i) => lerp(b[i], v, w))
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = X0 + i * CELL, z = Z0 + j * CELL, k = j * NX + i
      const [h, m, fo] = f(x, z)
      this.h[k] = h; this.marsh[k] = m; this.forest[k] = fo
      const t = smooth(8, 3, Math.abs(Math.abs(z + Math.sin(x / 23) * 4 * Math.sign(z)) - 15))
      if (Math.abs(x) < C.halfW + 20) { this.h[k] -= t * 1.7; this.dirt[k] = Math.max(t, smooth(60, 10, Math.abs(z)) * 0.7) }
    }
    // kráterek
    for (let n = 0; n < 230; n++) {
      const z = (r() * 2 - 1) * (C.zone - 20) * Math.sqrt(r()), x = (r() * 2 - 1) * C.halfW
      for (const s of [1, -1]) this.crater(x * s, z * s, 5 + r() * 5)
    }
    this.build(r)
    this.plant(r)
    this.stamp = new Int32Array(this.trees.length)
  }

  private lattice(i: number, j: number, s: number) {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s + this.seed, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16
    return (h >>> 0) / 2147483648 - 1
  }
  noise(x: number, z: number, s: number) {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j
    const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    return lerp(lerp(this.lattice(i, j, s), this.lattice(i + 1, j, s), a), lerp(this.lattice(i, j + 1, s), this.lattice(i + 1, j + 1, s), a), b)
  }
  private fbm(x: number, z: number, s: number) {
    return this.noise(x, z, s) * 0.6 + this.noise(x * 2.1, z * 2.1, s + 1) * 0.28 + this.noise(x * 4.3, z * 4.3, s + 2) * 0.12
  }
  private raw(x: number, z: number): number[] {
    const calm = 1 - 0.65 * smooth(C.zone - 60, C.zone + 40, Math.abs(z))
    const mid = smooth(25, 80, Math.abs(z))
    const hill = Math.pow(Math.max(0, this.fbm(x / 210, z / 210, 10) + 0.05), 1.25) * 62 * calm * lerp(0.35, 1, mid)
    let h = 5 + this.fbm(x / 90, z / 90, 20) * 3.2 + hill
    const m = smooth(0.08, 0.3, this.fbm(x / 165, z / 165, 30)) * smooth(10, 3, hill) * mid * lerp(0.3, 1, calm)
    h = lerp(Math.max(h, 2), -0.15 + this.noise(x / 11, z / 11, 40) * 0.75, m)
    const fo = smooth(-0.02, 0.2, this.fbm(x / 120, z / 120, 50)) * (1 - m) * smooth(20, 70, Math.abs(z))
    return [h, m, fo]
  }
  private crater(x: number, z: number, r: number) {
    if (this.sample(this.marsh, x, z) > 0.2) return
    for (let j = Math.floor((z - r * 1.6 - Z0) / CELL); j <= (z + r * 1.6 - Z0) / CELL; j++)
      for (let i = Math.floor((x - r * 1.6 - X0) / CELL); i <= (x + r * 1.6 - X0) / CELL; i++) {
        if (i < 0 || j < 0 || i >= NX || j >= NZ) continue
        const d = Math.hypot(X0 + i * CELL - x, Z0 + j * CELL - z) / r, k = j * NX + i
        this.h[k] += -1.9 * smooth(1, 0.1, d) + 0.45 * smooth(1.6, 1.1, d) * smooth(0.7, 1.1, d)
        if (this.h[k] < 0.5) this.h[k] = 0.5
        this.dirt[k] = Math.max(this.dirt[k], smooth(1.5, 0.6, d))
      }
  }
  private free(x: number, z: number, r: number) {
    return this.boxes.every(b => Math.abs(b.x - x) > b.hw + r || Math.abs(b.z - z) > b.hd + r)
  }
  isFree(x: number, z: number, r: number) { return this.free(x, z, r) && this.sample(this.marsh, x, z) < 0.3 }

  private build(r: () => number) {
    const add = (x: number, z: number, hw: number, hd: number, height: number, kind: BoxKind) => {
      const y = Math.min(this.height(x - hw, z - hd), this.height(x + hw, z - hd), this.height(x - hw, z + hd), this.height(x + hw, z + hd))
      const top = Math.max(y, this.height(x, z)) + height
      this.boxes.push({ x, z, y0: y - 1.5, y1: top, hw, hd, kind })
    }
    const both = (fn: (s: number) => void) => { fn(1); fn(-1) }
    for (const px of [-240, 0, 240]) {
      const x = px + (r() - 0.5) * 90, z = C.zone + 75 + r() * 110
      both(s => {
        const X = x * s, Z = z * s
        add(X - 3.2, Z, 0.45, 3, 1.25, 'sandbag'); add(X + 3.2, Z, 0.45, 3, 1.25, 'sandbag'); add(X, Z - s * 3, 3.6, 0.45, 1.25, 'sandbag')
        this.posts.push({ x: X, y: this.height(X, Z), z: Z, team: s < 0 ? 0 : 1 })
      })
    }
    const scatter = (n: number, zmin: number, zmax: number, rad: number, fn: (x: number, z: number, a: number, b: number, s: number) => void) => {
      for (let i = 0, t = 0; i < n && t < 400; t++) {
        const x = (r() * 2 - 1) * (C.halfW - 20), z = lerp(zmin, zmax, r())
        if (!this.isFree(x, z, rad) || this.sample(this.forest, x, z) > 0.6) continue
        i++; const a = r(), b = r()
        both(s => fn(x * s, z * s, a, b, s))
      }
    }
    scatter(13, C.zone + 25, C.zone + C.safe - 15, 14, (x, z, a, b) => add(x, z, a > 0.5 ? 4 : 5.5, a > 0.5 ? 5.5 : 4, 3 + b * 0.8, 'house'))
    scatter(11, 70, C.zone - 20, 14, (x, z, a, b) => {
      const w = 4 + a * 1.5, d = 4 + b * 1.5
      add(x - w, z, 0.3, d, 1 + b * 2, 'wall'); add(x + w, z + d * 0.4, 0.3, d * 0.6, 2.4, 'wall')
      add(x - w * 0.35, z - d, w * 0.65, 0.3, 1.6 + a, 'wall'); add(x + w * 0.5, z + d, w * 0.5, 0.3, 1.2, 'wall')
    })
    scatter(9, 40, C.zone - 40, 8, (x, z, a) => add(x, z, a > 0.5 ? 1.7 : 3.3, a > 0.5 ? 3.3 : 1.7, 1.7, 'wreck'))
    // homokzsákok a lövészárok előtt
    for (let x = -C.halfW + 30; x < C.halfW; x += 34) { const X = x + r() * 14; both(s => add(X * s, 4.5 * s, 2.2, 0.4, 0.9, 'sandbag')) }
  }

  private plant(r: () => number) {
    const S = 7.6
    for (let z = Z0 + 6; z < -Z0 - 6; z += S) for (let x = X0 + 6; x < -X0 - 6; x += S) {
      const X = x + (r() - 0.5) * S, Z = z + (r() - 0.5) * S
      const f = this.sample(this.forest, X, Z), m = this.sample(this.marsh, X, Z), roll = r()
      if (Math.abs(Z) < 26 || this.sample(this.dirt, X, Z) > 0.5) continue
      if (roll > f * 0.78 + 0.013 + (m > 0.4 ? 0.02 : 0)) continue
      if (!this.free(X, Z, 3)) continue
      const kind = m > 0.35 || r() < 0.05 ? 2 : this.noise(X / 70, Z / 70, 60) + (r() - 0.5) * 0.7 > 0 ? 0 : 1
      const h = kind === 0 ? 9 + r() * 6 : kind === 1 ? 7 + r() * 4 : 4 + r() * 3
      const t: Tree = { x: X, z: Z, y: this.height(X, Z) - 0.2, r: 0.16 + h * 0.013, h, cr: kind === 0 ? h * 0.19 : kind === 1 ? h * 0.25 : 0, c0: h * (kind === 0 ? 0.22 : 0.36), kind: kind as 0 | 1 | 2, rot: r() * 6.28 }
      const id = this.trees.push(t) - 1, R = Math.max(t.r, t.cr)
      for (let j = Math.floor((Z - R) / HASH); j <= Math.floor((Z + R) / HASH); j++)
        for (let i = Math.floor((X - R) / HASH); i <= Math.floor((X + R) / HASH); i++) {
          const k = i * 10007 + j, a = this.hash.get(k)
          if (a) a.push(id); else this.hash.set(k, [id])
        }
    }
  }

  sample(a: Float32Array, x: number, z: number) {
    const i = clamp(Math.round((x - X0) / CELL), 0, NX - 1), j = clamp(Math.round((z - Z0) / CELL), 0, NZ - 1)
    return a[j * NX + i]
  }
  height(x: number, z: number) {
    const u = clamp((x - X0) / CELL, 0, NX - 1.001), v = clamp((z - Z0) / CELL, 0, NZ - 1.001)
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * NX + i
    const b = this.h[k + 1], c = this.h[k + NX]
    if (fx + fz < 1) { const a = this.h[k]; return a + (b - a) * fx + (c - a) * fz }
    const d = this.h[k + NX + 1]
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz)
  }
  treesNear(x: number, z: number): number[] { return this.hash.get(Math.floor(x / HASH) * 10007 + Math.floor(z / HASH)) ?? [] }

  /** Van-e ág vagy lomb ezen a ponton (a drónt lassítja)? */
  inCanopy(p: V3) {
    for (const id of this.treesNear(p.x, p.z)) {
      const t = this.trees[id]
      if (t.cr && p.y > t.y + t.c0 && p.y < t.y + t.h && Math.hypot(p.x - t.x, p.z - t.z) < t.cr * (t.kind ? 1 : 1.1 - (p.y - t.y) / t.h)) return true
    }
    return false
  }

  /**
   * Sugárkövetés. Visszaadja az első szilárd találat távolságát (max, ha nincs),
   * és hogy mennyi látszik át a lombokon (1 = tiszta, 0 = semmi).
   */
  ray(o: V3, d: V3, max: number): { t: number; clear: number } {
    let best = max, clear = 1
    for (const b of this.boxes) {
      const t = rayBox(o, d, b)
      if (t >= 0 && t < best) best = t
    }
    // domborzat
    for (let t = 0.4; t < best;) {
      const y = o.y + d.y * t, gap = y - this.height(o.x + d.x * t, o.z + d.z * t)
      if (gap < 0) { best = t; break }
      if (y > 75 && d.y >= 0) break
      t += clamp(gap * 0.7, 0.5, 9)
    }
    // fák
    const n = ++this.stampN, hor = Math.hypot(d.x, d.z)
    const visit = (i: number, j: number) => {
      const a = this.hash.get(i * 10007 + j)
      if (a) for (const id of a) {
        if (this.stamp[id] === n) continue
        this.stamp[id] = n
        const t = this.trees[id], px = t.x - o.x, pz = t.z - o.z
        const s = hor > 1e-5 ? (px * d.x + pz * d.z) / (hor * hor) : 0
        if (s < 0 || s > best) continue
        const off = Math.hypot(px - d.x * s, pz - d.z * s), y = o.y + d.y * s - t.y
        if (off < t.r && y < t.h * 0.9 && y > 0) best = Math.min(best, Math.max(0, s - t.r))
        else if (t.cr && off < t.cr * 0.85 && y > t.c0 && y < t.h) clear *= 0.4
      }
    }
    let i = Math.floor(o.x / HASH), j = Math.floor(o.z / HASH)
    const si = Math.sign(d.x), sj = Math.sign(d.z)
    let ti = d.x ? ((i + (si > 0 ? 1 : 0)) * HASH - o.x) / d.x : Infinity, tj = d.z ? ((j + (sj > 0 ? 1 : 0)) * HASH - o.z) / d.z : Infinity
    for (let c = 0; c < 200; c++) {
      visit(i, j)
      if (Math.min(ti, tj) > best) break
      if (ti < tj) { i += si; ti += HASH / Math.abs(d.x) } else { j += sj; tj += HASH / Math.abs(d.z) }
    }
    return { t: best, clear }
  }
  /** 0..1: mennyire lát el `a` pontból `b` pontba. */
  sight(a: V3, b: V3) {
    const L = dist(a, b)
    if (L < 0.5) return 1
    const r = this.ray(a, { x: (b.x - a.x) / L, y: (b.y - a.y) / L, z: (b.z - a.z) / L }, L)
    return r.t < L - 0.6 ? 0 : r.clear
  }

  /** Kör alakú test kitolása fákból és dobozokból. */
  push(p: V3, rad: number, height: number) {
    for (const id of this.treesNear(p.x, p.z)) {
      const t = this.trees[id], dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), R = t.r + rad
      if (d < R && d > 1e-4) { p.x = t.x + (dx / d) * R; p.z = t.z + (dz / d) * R }
    }
    for (const b of this.boxes) {
      if (p.y >= b.y1 - 0.05 || p.y + height < b.y0) continue
      const dx = p.x - b.x, dz = p.z - b.z, ox = b.hw + rad - Math.abs(dx), oz = b.hd + rad - Math.abs(dz)
      if (ox > 0 && oz > 0) { if (ox < oz) p.x += dx < 0 ? -ox : ox; else p.z += dz < 0 ? -oz : oz }
    }
  }
  /** A talaj vagy a doboz teteje, amin állni lehet. */
  floor(p: V3) {
    let y = this.height(p.x, p.z)
    for (const b of this.boxes) if (p.y >= b.y1 - 0.3 && Math.abs(p.x - b.x) < b.hw + 0.2 && Math.abs(p.z - b.z) < b.hd + 0.2) y = Math.max(y, b.y1)
    return y
  }
}

function rayBox(o: V3, d: V3, b: Box) {
  let t0 = 0, t1 = 1e9
  const ax = (p: number, v: number, lo: number, hi: number) => {
    if (Math.abs(v) < 1e-7) { if (p < lo || p > hi) t1 = -1; return }
    let a = (lo - p) / v, c = (hi - p) / v
    if (a > c) [a, c] = [c, a]
    if (a > t0) t0 = a
    if (c < t1) t1 = c
  }
  ax(o.x, d.x, b.x - b.hw, b.x + b.hw); ax(o.z, d.z, b.z - b.hd, b.z + b.hd); ax(o.y, d.y, b.y0, b.y1)
  return t1 >= t0 ? t0 : -1
}
