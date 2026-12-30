import { BREAK, C } from './config.ts'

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

export type Tree = { x: number; y: number; z: number; r: number; h: number; cr: number; c0: number; kind: 0 | 1 | 2; rot: number; hp: number }
export type BoxKind = 'house' | 'ceiling' | 'roof' | 'crate' | 'wall' | 'sandbag' | 'wreck'
export type Box = { x: number; z: number; y0: number; y1: number; hw: number; hd: number; kind: BoxKind; src?: string; seg?: number; hp?: number }
/** Egy rombolás következménye: src melyik tárgyat kell újrarajzolni (h: ház, b: önálló doboz), tree: kidőlt fa. */
export type Break = { pos: V3; kind: BoxKind | 'tree' | 'ground'; n: number; cells?: number[]; src?: string; tree?: number; dx: number; dz: number; collapse?: House }
export type Hit = { t: number; clear: number; box?: Box; tree?: number }
/** Bejárható ház: falak ajtó- és ablaknyílásokkal, födém, tető. A doors pontok az ajtók közepe. */
export type House = { x: number; z: number; y: number; h: number; hw: number; hd: number; along: boolean; parts: Box[]; doors: { x: number; z: number; nx: number; nz: number }[]; solid: number; down?: boolean }
export type Post = { x: number; y: number; z: number; team: 0 | 1 }

const CELL = 4, HASH = 8
/** Ennyi részre oszlik egy cella oldala, ha kráter kerül bele. */
export const SUB = 8
const X0 = -520, Z0 = -960, NX = 261, NZ = 481

export class Terrain {
  seed: number
  cell = CELL; x0 = X0; z0 = Z0; nx = NX; nz = NZ
  h = new Float32Array(NX * NZ)
  marsh = new Float32Array(NX * NZ)
  forest = new Float32Array(NX * NZ)
  dirt = new Float32Array(NX * NZ)
  /** Földutak középvonala, és minden rácspont előjeles távolsága a legközelebbi úttól (messzebb: 99). */
  roads: V3[][] = []; widths: number[] = []
  off = new Float32Array(NX * NZ).fill(99)
  trees: Tree[] = []
  boxes: Box[] = []
  houses: House[] = []
  posts: Post[] = []
  /** Zászlóhelyek: ezek alól nem robban ki a talaj. */
  keep: V3[] = []
  /** Kráterek: a 4 méteres cellák fél méteres finomítása. pitAt: cella -> sorszám a pits tömbben (0: ép). */
  pitAt = new Int16Array(NX * NZ); pits: Float32Array[] = [new Float32Array(0)]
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
    this.pave(rng(seed ^ 0x70ad))
    this.build(r)
    this.plant(r)
    this.boxes.forEach((b, i) => { b.src = 'b' + i }); this.houses.forEach((H, i) => { for (const b of H.parts) b.src = 'h' + i; H.solid = this.solid(H) })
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
  /**
   * Földutak: főút a pálya közepén, egy-egy út a két szélén, a hátországokban keresztben összekötve, közöttük kisebb-nagyobb összekötő utak és csapások.
   * Mindnek saját szélessége van; az `off` távolság ezzel osztva értendő, így a keskeny és a széles út is ugyanúgy számolható.
   * A nyomvonal kisimítja a talajt, kiszárítja a mocsarat és kitisztítja az erdőt; ez is középpontosan szimmetrikus.
   */
  private pave(r: () => number) {
    const S = 4, p = [r() * 6.28, r() * 6.28, r() * 6.28], end = C.zone + C.safe - 35, X = (z: number) => 362 + 12 * Math.sin(z / 97 + p[0]) + 6 * Math.sin(z / 41 + p[1])
    const lines: V3[][] = [], wide: number[] = [], put = (L: V3[], w: number) => { lines.push(L); wide.push(w) }
    const edge: V3[] = []; for (let z = -end; z <= end; z += S) edge.push(v3(X(z), 0, z))
    put(edge, 1)
    const cz = (x: number) => C.zone + 42 + 8 * Math.sin(x / 70 + p[2]), cross: V3[] = [], x1 = X(cz(362)), x0 = -X(-cz(-362))
    for (let x = x0; x < x1; x += S) cross.push(v3(x, 0, cz(x))); cross.push(v3(x1, 0, cz(x1)))
    put(cross, 1.15)
    const A = 45 + r() * 25, B = 12 + r() * 10, W = 120 + r() * 50, mid = (z: number) => A * Math.sin(z / W) + B * Math.sin(z / 47), main: V3[] = [] // főút középen
    let mz = 0; for (; mz < cz(mid(mz)); mz += S) main.push(v3(mid(mz), 0, mz)); main.push(v3(mid(mz), 0, cz(mid(mz))))
    put(main, 1.4)
    const bz = (x: number) => end - 4 + 3 * Math.sin(x / 50 + p[0]), rear: V3[] = [] // hátsó csapás
    for (let x = -X(-end); x < X(end); x += S) rear.push(v3(x, 0, bz(x))); put(rear, 0.75)
    for (const x0 of [-225, -75, 75, 225]) { const b: V3[] = [], w = 6 + r() * 8; let z = cz(x0); for (; z < bz(x0); z += S) b.push(v3(x0 + w * Math.sin((z - cz(x0)) / 30), 0, z)); if (r() < 0.75) put(b, 0.72) }
    for (const s of [1, -1]) {
      const z0 = s * (190 + r() * 150), a = 14 + r() * 16, w = 55 + r() * 25, link = (z0: number, a: number, w: number, to: number, width: number) => { // a szélső úttól befelé; to = 0: a főútig
        const from = X(z0), b: V3[] = []
        for (let x = from; x > to; x -= S) { const z = z0 + a * Math.sin((from - x) / w); if (!to && x < mid(z)) break; b.push(v3(x, 0, z)) }
        put(b, width)
      }
      link(z0, a, w, 0, 1); link(s * (400 + r() * 130), 10 + r() * 14, 45 + r() * 25, 0, 0.75)
      if (r() < 0.7) link(s * (70 + r() * 50), 6 + r() * 8, 40 + r() * 20, 120 + r() * 100, 0.72)
    }
    lines.forEach((L, i) => { this.roads.push(L, L.map(q => v3(-q.x, 0, -q.z))); this.widths.push(wide[i], wide[i]) })
    for (const L of this.roads) {
      const raw = L.map(q => this.height(q.x, q.z))
      L.forEach((q, i) => { let n = 0, y = 0; for (let k = -8; k <= 8; k++) { const v = raw[clamp(i + k, 0, L.length - 1)]; y += v; n++ } q.y = Math.max(0.9, y / n) })
    }
    // a becsatlakozó végek a korábbi (nagyobb) utak magasságához igazodnak
    for (const L of this.roads.slice(2)) for (const e of [0, L.length - 1]) {
      let best: V3 | null = null, bd = 9
      for (const M of this.roads.slice(0, this.roads.indexOf(L) & ~1)) for (const q of M) { const d = Math.hypot(q.x - L[e].x, q.z - L[e].z); if (d < bd) { bd = d; best = q } }
      if (best) { const dy = best.y - L[e].y; for (let i = 0; i < 12 && i < L.length; i++) L[e ? e - i : i].y += dy * (1 - smooth(1, 12, i)) }
    }
    const R = 30, near = new Float32Array(NX * NZ).fill(99), top = new Float32Array(NX * NZ)
    for (const [n, L] of this.roads.entries()) for (let i = 0, w = this.widths[n]; i + 1 < L.length; i++) {
      const a = L[i], b = L[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz
      for (let j = Math.max(0, Math.ceil((a.z - R - Z0) / CELL)); j <= Math.min(NZ - 1, (a.z + R - Z0) / CELL); j++) for (let q = Math.max(0, Math.ceil((a.x - R - X0) / CELL)); q <= Math.min(NX - 1, (a.x + R - X0) / CELL); q++) {
        const px = X0 + q * CELL - a.x, pz = Z0 + j * CELL - a.z, t = clamp((px * dx + pz * dz) / l2, 0, 1), d = Math.hypot(px - dx * t, pz - dz * t) / w, k = j * NX + q
        if (d < near[k]) { near[k] = d; this.off[k] = d * (px * dz - pz * dx < 0 ? -1 : 1); top[k] = lerp(a.y, b.y, t) }
      }
    }
    for (let k = 0; k < near.length; k++) {
      const d = near[k]; if (d > 12) continue
      this.h[k] = lerp(top[k], this.h[k], smooth(3.6, 11, d)); this.marsh[k] *= smooth(3, 9, d); this.forest[k] *= smooth(3, 10, d)
      const dirt = smooth(5.5, 2.5, d) * 0.62; this.dirt[k] = d < 6 ? lerp(dirt, this.dirt[k], smooth(3, 6, d)) : this.dirt[k]
    }
  }
  /** Távolság a legközelebbi földút középvonalától (30 méteren túl 99). */
  roadGap(x: number, z: number) { const i = clamp((x - X0) / CELL, 0, NX - 1.001), j = clamp((z - Z0) / CELL, 0, NZ - 1.001), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * NX + a, o = this.off
    const q = [o[k], o[k + 1], o[k + NX], o[k + NX + 1]], n = Math.min(...q.map(Math.abs)); if (n > 8) return n
    return Math.min(Math.abs(lerp(lerp(q[0], q[1], u), lerp(q[2], q[3], u), v)), n + 6) }
  /** A legközelebbi pont egy földúton. */
  roadAt(x: number, z: number) { let best = this.roads[0][0], bd = 1e9; for (const L of this.roads) for (const q of L) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = q } } return best }

  private free(x: number, z: number, r: number) {
    const out = (b: { x: number; z: number; hw: number; hd: number }) => Math.abs(b.x - x) > b.hw + r || Math.abs(b.z - z) > b.hd + r
    return this.roadGap(x, z) > r + 1.5 && this.houses.every(out) && this.boxes.every(b => Math.abs(b.x - x) > b.hw + r || Math.abs(b.z - z) > b.hd + r)
  }
  isFree(x: number, z: number, r: number) { return this.free(x, z, r) && this.sample(this.marsh, x, z) < 0.3 }

  /** Ház a kiegyengetett talajon. L: hosszanti, W: keresztirányú félméret. */
  private house(x: number, z: number, hw: number, hd: number, h: number, flip: number) {
    const y = this.height(x, z), R = 11
    for (let j = 0; j < NZ; j++) { const dz = Math.abs(Z0 + j * CELL - z) - hd; if (dz < R) for (let i = 0; i < NX; i++) {
      const dx = Math.abs(X0 + i * CELL - x) - hw; if (dx >= R) continue
      const k = j * NX + i; this.h[k] = lerp(y, this.h[k], smooth(4.2, R, Math.max(dx, dz)))
    } }
    const along = hd > hw, L = along ? hd : hw, W = along ? hw : hd, t = 0.14
    const H: House = { x, z, y, h, hw, hd, along, parts: [], doors: [], solid: 0 }
    // helyi tengelyek: l a hosszanti, w a keresztirány
    const add = (l0: number, l1: number, w0: number, w1: number, y0: number, y1: number, kind: BoxKind = 'house') => {
      const l = ((l0 + l1) / 2) * flip, w = ((w0 + w1) / 2) * flip, a = (l1 - l0) / 2, b = (w1 - w0) / 2
      H.parts.push(along ? { x: x + w, z: z + l, hw: b, hd: a, y0: y + y0, y1: y + y1, kind } : { x: x + l, z: z + w, hw: a, hd: b, y0: y + y0, y1: y + y1, kind })
    }
    const HEAD = 2.5, SILL = 0.8
    const wall = (len: number, holes: { c: number; w: number; sill: number }[], put: (a: number, b: number, y0: number, y1: number) => void) => {
      let from = -len
      for (const q of holes) { put(from, q.c - q.w, -1, h); if (q.sill) put(q.c - q.w, q.c + q.w, -1, q.sill); put(q.c - q.w, q.c + q.w, HEAD, h); from = q.c + q.w }
      put(from, len, -1, h)
    }
    for (const s of [-1, 1]) {
      wall(L, [{ c: -L * 0.58, w: 0.6, sill: SILL }, { c: 0, w: 0.75, sill: 0 }, { c: L * 0.58, w: 0.6, sill: SILL }], (a, b, y0, y1) => add(a, b, s * W - t, s * W + t, y0, y1))
      wall(W - t, [{ c: 0, w: 0.6, sill: SILL }], (a, b, y0, y1) => add(s * L - t, s * L + t, a, b, y0, y1))
      H.doors.push(along ? { x: x + s * W, z, nx: s, nz: 0 } : { x, z: z + s * W, nx: 0, nz: s })
    }
    add(-L - t, L + t, -W - t, W + t, h, h + 0.15, 'ceiling')
    const SEG = 6, sl = (L * 2 + 0.8) / SEG
    for (let i = 0; i < SEG; i++) for (const [a, b, k] of [[0, 0.18, 0.46], [0.18, 0.36, 0.28], [0.36, 0.54, 0.1]]) { add(-L - 0.4 + i * sl, -L - 0.4 + (i + 1) * sl, -W * 2 * k, W * 2 * k, h + 0.15 + a * W * 2, h + 0.15 + b * W * 2, 'roof'); H.parts[H.parts.length - 1].seg = i }
    add(-L + 0.4, -L + 1.7, -W + 0.4, -W + 1.2, 0, 0.9, 'crate'); add(L - 1.3, L - 0.4, W - 1.6, W - 0.4, 0, 0.75, 'crate')
    this.houses.push(H)
  }
  inside(p: { x: number; z: number }, m = 0): House | null { return this.houses.find(h => Math.abs(p.x - h.x) < h.hw + m && Math.abs(p.z - h.z) < h.hd + m) ?? null }

  /** Van-e ép födém a pont fölött? */
  roofed(p: V3) { const H = this.inside(p); return !!H && p.y < H.y + H.h && H.parts.some(b => b.kind === 'ceiling' && Math.abs(p.x - b.x) <= b.hw && Math.abs(p.z - b.z) <= b.hd) }

  private build(r: () => number) {
    const add = (x: number, z: number, hw: number, hd: number, height: number, kind: BoxKind) => {
      const y = Math.min(this.height(x - hw, z - hd), this.height(x + hw, z - hd), this.height(x - hw, z + hd), this.height(x + hw, z + hd))
      const top = Math.max(y, this.height(x, z)) + height
      this.boxes.push({ x, z, y0: y - 1.5, y1: top, hw, hd, kind })
    }
    const both = (fn: (s: number) => void) => { fn(1); fn(-1) }
    for (const px of [-300, -150, 0, 150, 300]) {
      const x = px + (r() - 0.5) * 50, z = C.zone + 75 + r() * 110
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
    scatter(13, C.zone + 25, C.zone + C.safe - 15, 19, (x, z, a, b, s) => this.house(x, z, a > 0.5 ? 4 : 5.5, a > 0.5 ? 5.5 : 4, 3 + b * 0.5, s))
    scatter(11, 70, C.zone - 20, 14, (x, z, a, b) => {
      const w = 4 + a * 1.5, d = 4 + b * 1.5
      add(x - w, z, 0.3, d, 1 + b * 2, 'wall'); add(x + w, z + d * 0.4, 0.3, d * 0.6, 2.4, 'wall')
      add(x - w * 0.35, z - d, w * 0.65, 0.3, 1.6 + a, 'wall'); add(x + w * 0.5, z + d, w * 0.5, 0.3, 1.2, 'wall')
    })
    scatter(9, 40, C.zone - 40, 8, (x, z, a) => add(x, z, a > 0.5 ? 1.7 : 3.3, a > 0.5 ? 3.3 : 1.7, 1.7, 'wreck'))
    // homokzsákok a lövészárok előtt
    for (let x = -C.halfW + 30; x < C.halfW; x += 34) { const X = x + r() * 14; if (this.roadGap(X, 4.5) > 7) both(s => add(X * s, 4.5 * s, 2.2, 0.4, 0.9, 'sandbag')) }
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
      const t: Tree = { x: X, z: Z, y: this.height(X, Z) - 0.2, r: 0.16 + h * 0.013, h, cr: kind === 0 ? h * 0.19 : kind === 1 ? h * 0.25 : 0, c0: h * (kind === 0 ? 0.22 : 0.36), kind: kind as 0 | 1 | 2, rot: r() * 6.28, hp: 14 + (0.16 + h * 0.013) * 60 }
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
  height(x: number, z: number) { return this.pits.length > 1 ? this.base(x, z) + this.pit(x, z) : this.base(x, z) }
  /** A kráterek miatti magasságkülönbség egy ponton. */
  pit(x: number, z: number) {
    const u = clamp((x - X0) / CELL, 0, NX - 1.001), v = clamp((z - Z0) / CELL, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), n = this.pitAt[j * NX + i]
    if (!n) return 0
    const o = this.pits[n], a = (u - i) * SUB, b = (v - j) * SUB, p = Math.floor(a), q = Math.floor(b), fx = a - p, fz = b - q, k = q * (SUB + 1) + p, B = o[k + 1], C2 = o[k + SUB + 1]
    if (fx + fz < 1) return o[k] + (B - o[k]) * fx + (C2 - o[k]) * fz
    const D = o[k + SUB + 2]; return D + (C2 - D) * (1 - fx) + (B - D) * (1 - fz)
  }
  private base(x: number, z: number) {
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
  ray(o: V3, d: V3, max: number): Hit {
    let best = max, clear = 1, box: Box | undefined, tree: number | undefined
    for (const b of this.boxes) {
      const t = rayBox(o, d, b)
      if (t >= 0 && t < best) { best = t; box = b }
    }
    for (const h of this.houses) {
      const t = rayBox(o, d, { x: h.x, z: h.z, hw: h.hw + 0.8, hd: h.hd + 0.8, y0: h.y - 1, y1: h.y + h.h + 7, kind: 'house' })
      if (t < 0 || t >= best) continue
      for (const b of h.parts) { const q = rayBox(o, d, b); if (q >= 0 && q < best) { best = q; box = b } }
    }
    // domborzat
    for (let t = 0.4; t < best;) {
      const y = o.y + d.y * t, gap = y - this.height(o.x + d.x * t, o.z + d.z * t)
      if (gap < 0) { best = t; box = undefined; break }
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
        if (off < t.r && y < t.h * 0.9 && y > 0) { const q = Math.max(0, s - t.r); if (q < best) { best = q; box = undefined; tree = id } }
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
    return { t: best, clear, box, tree }
  }
  /** 0..1: mennyire lát el `a` pontból `b` pontba. */
  sight(a: V3, b: V3) {
    const L = dist(a, b)
    if (L < 0.5) return 1
    const r = this.ray(a, { x: (b.x - a.x) / L, y: (b.y - a.y) / L, z: (b.z - a.z) / L }, L)
    return r.t < L - 0.6 ? 0 : r.clear
  }

  /** A legközelebbi felület normálisa egy becsapódási pontnál (gránát pattanásához). */
  normal(p: V3, d: V3): V3 {
    if (p.y - this.height(p.x, p.z) < 0.25) { const x = this.height(p.x - 0.5, p.z) - this.height(p.x + 0.5, p.z), z = this.height(p.x, p.z - 0.5) - this.height(p.x, p.z + 0.5), l = Math.hypot(x, 1, z); return { x: x / l, y: 1 / l, z: z / l } }
    let best = 0.4, n: V3 | null = null
    for (const b of this.boxesNear(p)) {
      const dx = Math.abs(p.x - b.x) - b.hw, dz = Math.abs(p.z - b.z) - b.hd, dy = Math.max(b.y0 - p.y, p.y - b.y1), m = Math.max(dx, dy, dz)
      if (Math.abs(m) < best) { best = Math.abs(m); n = m === dy ? v3(0, p.y > (b.y0 + b.y1) / 2 ? 1 : -1, 0) : m === dx ? v3(Math.sign(p.x - b.x), 0, 0) : v3(0, 0, Math.sign(p.z - b.z)) }
    }
    const l = Math.hypot(d.x, d.z) || 1
    return n ?? v3(-d.x / l, 0, -d.z / l) // fatörzs
  }
  private boxesNear(p: V3) { const h = this.inside(p, 1.5); return h ? h.parts : this.boxes }
  /** Kör alakú test kitolása fákból és dobozokból. */
  push(p: V3, rad: number, height: number) {
    for (const id of this.treesNear(p.x, p.z)) {
      const t = this.trees[id], dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), R = t.r + rad
      if (d < R && d > 1e-4) { p.x = t.x + (dx / d) * R; p.z = t.z + (dz / d) * R }
    }
    for (const b of this.boxesNear(p)) {
      if (p.y >= b.y1 - 0.05 || p.y + height < b.y0) continue
      const dx = p.x - b.x, dz = p.z - b.z, ox = b.hw + rad - Math.abs(dx), oz = b.hd + rad - Math.abs(dz)
      if (ox > 0 && oz > 0) { if (ox < oz) p.x += dx < 0 ? -ox : ox; else p.z += dz < 0 ? -oz : oz }
    }
  }
  // ---- rombolás ----
  private chips = new Map<string, number>()
  /** Tartófalak hossza derékmagasságban: ebből látszik, mikor dől össze a ház. */
  private solid(H: House) { let n = 0; for (const b of H.parts) if (b.kind === 'house' && b.y0 < H.y + 1.6 && b.y1 > H.y + 1.6) n += Math.max(b.hw, b.hd) * 2; return n }
  private group(src: string) { return src[0] === 'h' ? this.houses[Number(src.slice(1))].parts : this.boxes }
  /** Tégla alakú lyukak kivágása egy dobozból; a maradék kisebb dobozokra esik szét. */
  private carve(list: Box[], b: Box, holes: number[][]): boolean {
    let ps = [b]
    for (const h of holes) ps = ps.flatMap(p => cut(p, h))
    if (ps.length === 1 && ps[0] === b) return false
    const g = this.height(b.x, b.z)
    ps = ps.filter(p => p.y1 - p.y0 > (b.kind === 'ceiling' ? 0.1 : 0.2) && Math.max(p.hw, p.hd) > 0.12 && Math.min(p.hw, p.hd) > 0.05 && !(p.y0 < g && p.y1 < g + 0.4))
    list.splice(list.indexOf(b), 1, ...ps)
    return true
  }
  /** Ami már semmin sem áll, az leesik; a meggyengült ház összedől. */
  private settle(src: string, rand: () => number): Break[] {
    const list = this.group(src), own = list.filter(b => b.src === src), out: Break[] = [], seen = new Set<Box>(), H = src[0] === 'h' ? this.houses[Number(src.slice(1))] : null
    const todo = own.filter(b => b.y0 <= this.height(b.x, b.z) + 0.1); for (const b of todo) seen.add(b)
    while (todo.length) { const a = todo.pop()!; for (const b of own) if (!seen.has(b) && touch(a, b)) { seen.add(b); todo.push(b) } }
    const drop = (b: Box) => { const i = list.indexOf(b); if (i >= 0) list.splice(i, 1); out.push({ pos: v3(b.x, (b.y0 + b.y1) / 2, b.z), kind: b.kind, n: 5, src, dx: 0, dz: 0 }) }
    for (const b of own) if (!seen.has(b)) drop(b)
    if (H && !H.down && this.solid(H) < H.solid * BREAK.collapse) {
      H.down = true
      for (const b of [...H.parts]) { if (b.kind !== 'house' || b.y0 > H.y + 0.4) drop(b); else b.y1 = Math.min(b.y1, H.y + 0.5 + rand() * 0.6) }
      out.push({ pos: v3(H.x, H.y + 1, H.z), kind: 'house', n: 60, src, dx: 0, dz: 0, collapse: H })
    }
    return out
  }
  private fell(id: number, dx: number, dz: number): Break {
    const t = this.trees[id], R = Math.max(t.r, t.cr), l = Math.hypot(dx, dz) || 1
    for (let j = Math.floor((t.z - R) / HASH); j <= Math.floor((t.z + R) / HASH); j++) for (let i = Math.floor((t.x - R) / HASH); i <= Math.floor((t.x + R) / HASH); i++) { const k = i * 10007 + j, a = this.hash.get(k); if (a) this.hash.set(k, a.filter(q => q !== id)) }
    t.hp = 0
    return { pos: v3(t.x, t.y + 0.8, t.z), kind: 'tree', n: 6, tree: id, dx: dx / l, dz: dz / l }
  }
  /** Krátert robbant a talajba; a házak padlója és a zászlóhelyek épek maradnak. */
  private dig(at: V3, R: number, deep: number, cap: number): Break[] {
    const gap = Math.max(0, at.y - this.height(at.x, at.z)), power = deep * smooth(1.9, 0.5, gap), E = R * 1.35
    if (power < 0.1) return []
    const cells: number[] = [], step = CELL / SUB; let low = 0
    for (let j = Math.floor((at.z - E - Z0) / CELL); j <= (at.z + E - Z0) / CELL; j++) for (let i = Math.floor((at.x - E - X0) / CELL); i <= (at.x + E - X0) / CELL; i++) {
      if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) continue
      const k = j * NX + i; let n = this.pitAt[k]
      if (!n) { if (this.pits.length > 30000) continue; n = this.pitAt[k] = this.pits.push(new Float32Array((SUB + 1) ** 2)) - 1 }
      const o = this.pits[n]; cells.push(k)
      for (let b = 0; b <= SUB; b++) for (let a = 0; a <= SUB; a++) {
        const x = X0 + i * CELL + a * step, z = Z0 + j * CELL + b * step, d = Math.hypot(x - at.x, z - at.z) / R
        if (d >= 1.35) continue
        let m = 1 // a házak és a zászlók körül elhal
        for (const h of this.houses) { const q = Math.max(Math.abs(x - h.x) - h.hw, Math.abs(z - h.z) - h.hd); if (q < 1.2) m = Math.min(m, smooth(0.5, 1.2, q)) }
        for (const f of this.keep) { const q = Math.hypot(x - f.x, z - f.z); if (q < 2.2) m = Math.min(m, smooth(0.9, 2.2, q)) }
        const w = a + b * (SUB + 1), rough = 1 + this.noise(x * 1.3, z * 1.3, 90) * 0.18, v = o[w] + (smooth(1, 0.1, d) * -power * rough + smooth(1.35, 1.05, d) * smooth(0.75, 1.05, d) * power * 0.2) * m
        o[w] = Math.min(0.5, Math.max(v, Math.min(o[w], -cap))); low = Math.min(low, o[w])
      }
    }
    return low < -0.05 ? [{ pos: v3(at.x, this.height(at.x, at.z), at.z), kind: 'ground', n: Math.round(R * 5), cells, dx: 0, dz: 0 }] : []
  }
  /** Robbanás hatása a tereptárgyakra. */
  blast(at: V3, P: typeof BREAK.drone, rand: () => number): Break[] {
    const out = this.dig(at, P.pit, P.deep, P.cap), R = P.R
    for (const list of [this.boxes, ...this.houses.filter(h => Math.abs(h.x - at.x) < h.hw + R + 1 && Math.abs(h.z - at.z) < h.hd + R + 1).map(h => h.parts)]) {
      const hit = new Set<string>()
      for (const b of [...list]) {
        const dx = Math.max(0, Math.abs(at.x - b.x) - b.hw), dz = Math.max(0, Math.abs(at.z - b.z) - b.hd), dy = Math.max(0, b.y0 - at.y, at.y - b.y1), d = Math.hypot(dx, dy, dz)
        if (!b.src || d >= R + (b.kind === 'wreck' ? 0.8 : 0) || !list.includes(b)) continue
        const pos = v3(clamp(at.x, b.x - b.hw, b.x + b.hw), clamp(at.y, b.y0, b.y1), clamp(at.z, b.z - b.hd, b.z + b.hd)); let n = 9
        if (b.kind === 'crate') list.splice(list.indexOf(b), 1)
        else if (b.kind === 'roof') { if (d > R * 0.7) continue; for (const q of list.filter(q => q.kind === 'roof' && q.seg === b.seg)) list.splice(list.indexOf(q), 1) }
        else if (b.kind === 'wreck') { if (b.hp === 0) continue; b.hp = Math.max(0, (b.hp ?? 3) - P.metal); if (b.hp < 0.01) { b.hp = 0; b.y1 -= 1; n = 25 } else n = 4 }
        else {
          const thin = b.kind === 'ceiling' ? dy : b.hw < b.hd ? dx : dz, e = Math.sqrt(R * R - thin * thin) * (0.88 + rand() * 0.24)
          const holes = [[e, e * 0.5], [e * 0.78, e * 0.78], [e * 0.5, e]].map(([u, v]) => b.kind === 'ceiling' ? [at.x - u, at.x + u, -1e3, 1e3, at.z - v, at.z + v]
            : b.hw < b.hd ? [-1e4, 1e4, at.y - v, b.kind === 'sandbag' ? 1e3 : at.y + v, at.z - u, at.z + u] : [at.x - u, at.x + u, at.y - v, b.kind === 'sandbag' ? 1e3 : at.y + v, -1e4, 1e4])
          if (!this.carve(list, b, holes)) continue
        }
        hit.add(b.src); out.push({ pos, kind: b.kind, n, src: b.src, dx: 0, dz: 0 })
      }
      for (const s of hit) out.push(...this.settle(s, rand))
    }
    const seen = new Set<number>()
    for (const ox of [-P.tree, 0, P.tree]) for (const oz of [-P.tree, 0, P.tree]) for (const id of this.treesNear(at.x + ox, at.z + oz)) {
      if (seen.has(id)) continue; seen.add(id)
      const t = this.trees[id], dx = t.x - at.x, dz = t.z - at.z
      if (Math.hypot(dx, dz) < P.tree && at.y < t.y + t.h * 0.8 + 1) out.push(this.fell(id, dx, dz))
    }
    return out
  }
  /** Egy lövedék (vagy szúrás) becsapódása: sok találat ugyanott lyukat üt, kidönti a fát, széttöri a ládát. */
  chip(at: V3, d: V3, hit: Hit, power: number, rand: () => number): Break[] {
    if (hit.tree !== undefined) { const t = this.trees[hit.tree]; return (t.hp -= power) <= 0 ? [this.fell(hit.tree, d.x, d.z)] : [] }
    const b = hit.box; if (!b?.src || b.kind === 'wreck') return []
    const whole = b.kind === 'crate' || b.kind === 'roof', k = b.src + (whole ? `${b.kind}${b.seg ?? b.x}` : `${Math.round(at.x * 2)},${Math.round(at.y * 2)},${Math.round(at.z * 2)}`), n = (this.chips.get(k) ?? 0) + power
    if (n < BREAK.tough[b.kind]) { this.chips.set(k, n); return [] }
    this.chips.delete(k)
    const list = this.group(b.src), e = 0.36
    if (whole) { for (const q of list.filter(q => q === b || (b.kind === 'roof' && q.kind === 'roof' && q.seg === b.seg))) list.splice(list.indexOf(q), 1) }
    else if (!this.carve(list, b, [b.kind === 'ceiling' ? [at.x - e, at.x + e, -1e3, 1e3, at.z - e, at.z + e] : b.hw < b.hd ? [-1e4, 1e4, at.y - e, b.kind === 'sandbag' ? 1e3 : at.y + e, at.z - e, at.z + e] : [at.x - e, at.x + e, at.y - e, b.kind === 'sandbag' ? 1e3 : at.y + e, -1e4, 1e4]])) return []
    return [{ pos: { ...at }, kind: b.kind, n: whole ? 8 : 3, src: b.src, dx: d.x, dz: d.z }, ...this.settle(b.src, rand)]
  }

  /** A talaj vagy a doboz teteje, amin állni lehet. */
  floor(p: V3) {
    let y = this.height(p.x, p.z)
    for (const b of this.boxesNear(p)) if (p.y >= b.y1 - 0.3 && Math.abs(p.x - b.x) < b.hw + 0.2 && Math.abs(p.z - b.z) < b.hd + 0.2) y = Math.max(y, b.y1)
    return y
  }
}

/** Doboz mínusz lyuk (x0,x1,y0,y1,z0,z1): előbb a két oldala marad meg teljes magasságban, aztán az alja és a teteje. */
function cut(b: Box, h: number[]): Box[] {
  const r = [b.x - b.hw, b.x + b.hw, b.y0, b.y1, b.z - b.hd, b.z + b.hd], out: Box[] = []
  for (let a = 0; a < 6; a += 2) if (h[a] >= r[a + 1] - 1e-6 || h[a + 1] <= r[a] + 1e-6) return [b]
  const put = (q: number[]) => out.push({ ...b, x: (q[0] + q[1]) / 2, hw: (q[1] - q[0]) / 2, y0: q[2], y1: q[3], z: (q[4] + q[5]) / 2, hd: (q[5] - q[4]) / 2 })
  for (const a of [0, 4, 2]) {
    if (h[a] > r[a]) { const q = [...r]; q[a + 1] = h[a]; put(q); r[a] = h[a] }
    if (h[a + 1] < r[a + 1]) { const q = [...r]; q[a] = h[a + 1]; put(q); r[a + 1] = h[a + 1] }
  }
  return out
}
/** Lappal (nem csak éllel) érintkeznek-e. */
function touch(a: Box, b: Box) {
  const o = [a.hw + b.hw - Math.abs(a.x - b.x), a.hd + b.hd - Math.abs(a.z - b.z), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)]
  return o.every(v => v > -0.05) && o.filter(v => v > 0.05).length >= 2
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
