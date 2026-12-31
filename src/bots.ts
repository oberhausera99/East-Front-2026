import { C, NADE, side, type Slot } from './config.ts'
import { armed, crew, heading, type Bike } from './bikes.ts'
import { clamp, dist, dist2, type House, type V3 } from './terrain.ts'
import { angDiff, emptyCmd, eye, yawTo, type Cmd, type Drone, type Flag, type Soldier, type World } from './sim.ts'

const G = 20, GX = (C.halfW * 2) / G, GZ = ((C.zone + C.safe) * 2) / G

/** Útkeresés 20 méteres rácson. `sneak`: a takarást adó mezők olcsóbbak; `ride`: motorral, a földutakat keresve. */
function path(w: World, from: V3, to: V3, sneak: number, salt: number, ride = false): V3[] {
  const T = w.terrain, cx = (x: number) => clamp(Math.floor((x + C.halfW) / G), 0, GX - 1), cz = (z: number) => clamp(Math.floor((z + C.zone + C.safe) / G), 0, GZ - 1)
  const X = (i: number) => (i + 0.5) * G - C.halfW, Z = (j: number) => (j + 0.5) * G - C.zone - C.safe
  const start = cz(from.z) * GX + cx(from.x), goal = cz(to.z) * GX + cx(to.x), gi = goal % GX, gj = Math.floor(goal / GX)
  const g = new Float32Array(GX * GZ).fill(1e9), prev = new Int32Array(GX * GZ).fill(-1), done = new Uint8Array(GX * GZ)
  g[start] = 0
  const heap: [number, number][] = [[0, start]]
  const pop = () => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m }
    }
    return top
  }
  while (heap.length) {
    const [, k] = pop()
    if (k === goal) break
    if (done[k]) continue
    done[k] = 1
    const i = k % GX, j = Math.floor(k / GX)
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj
      if ((!di && !dj) || a < 0 || b < 0 || a >= GX || b >= GZ) continue
      const n = b * GX + a, x = X(a), z = Z(b), f = T.sample(T.forest, x, z), m = T.sample(T.marsh, x, z)
      const cost = ride ? Math.hypot(di, dj) * (T.roadGap(x, z) < 13 ? 0.35 : 1 + f * 2.5 + m * 6) : Math.hypot(di, dj) * (1 + m * 0.7 + sneak * ((1 - f) * (1 - m * 0.6) * 2.2 + Math.abs(T.noise(x / 60, z / 60, salt)) * 2.5) + Math.abs(T.height(x, z) - T.height(X(i), Z(j))) * 0.12)
      if (g[k] + cost < g[n]) {
        g[n] = g[k] + cost; prev[n] = k
        heap.push([g[n] + Math.hypot(a - gi, b - gj) * (ride ? 0.35 : 1), n])
        for (let q = heap.length - 1; q > 0;) { const p = (q - 1) >> 1; if (heap[p][0] <= heap[q][0]) break; [heap[p], heap[q]] = [heap[q], heap[p]]; q = p }
      }
    }
  }
  const out: V3[] = [{ ...to }]
  for (let k = prev[goal]; k >= 0 && k !== start; k = prev[k]) { const p = { x: X(k % GX), y: 0, z: Z(Math.floor(k / GX)) }; out.push(ride && T.roadGap(p.x, p.z) < 13 ? { ...T.roadAt(p.x, p.z) } : p) }
  return out.reverse().filter((p, i, a) => i === a.length - 1 || !T.inside(p, 1.5))
}

/** Merre induljon, ha ház van az útban: megkerüli, vagy az ajtón megy ki-be. */
function around(T: World['terrain'], s: V3, p: V3): V3 {
  const hits = (a: V3, b: V3, h: House, m: number) => {
    let t0 = 0, t1 = 1
    for (const [o, d, c, r] of [[a.x, b.x - a.x, h.x, h.hw + m], [a.z, b.z - a.z, h.z, h.hd + m]]) {
      if (Math.abs(d) < 1e-6) { if (Math.abs(o - c) > r) return false; continue }
      let u = (c - r - o) / d, v = (c + r - o) / d; if (u > v) [u, v] = [v, u]
      t0 = Math.max(t0, u); t1 = Math.min(t1, v)
    }
    return t1 > t0
  }
  const at = (d: House['doors'][0], k: number): V3 => ({ x: d.x + d.nx * k, y: 0, z: d.z + d.nz * k }), near = (h: House, q: V3) => h.doors.reduce((a, b) => (dist2(at(a, 0), q) < dist2(at(b, 0), q) ? a : b))
  // kezelőállás: elöl és oldalt homokzsák, csak hátulról járható
  const post = (q: V3) => T.posts.find(b => Math.abs(b.x - q.x) < 3.3 && Math.abs(b.z - q.z) < 3.1), sp = post(s), pp = post(p), back = (b: World['terrain']['posts'][0]) => ({ x: b.x, y: 0, z: b.z + (b.team ? 5 : -5) })
  if (sp && sp !== pp) return back(sp)
  if (pp && sp !== pp && dist2(s, back(pp)) > 1.5 && dist2(s, p) < 25) p = back(pp)
  const sin = T.inside(s, 0.4), pin = T.inside(p)
  if (sin) {
    if (sin === pin) return p
    const d = near(sin, s), off = Math.abs(d.nx ? s.z - d.z : s.x - d.x)
    return off > 0.45 ? at(d, -0.9) : at(d, 1.6)
  }
  if (pin && dist2(s, p) < 25) {
    const d = near(pin, s), off = Math.abs(d.nx ? s.z - d.z : s.x - d.x), out = d.nx ? (s.x - d.x) * d.nx : (s.z - d.z) * d.nz
    if (off < 0.45 && out > 0) return at(d, -1.2)
    p = at(d, 1.6)
  }
  let best = p, bd = 40
  for (const h of [...T.houses, ...T.posts.filter(b => dist2(b, s) < 14 && b !== pp).map(b => ({ x: b.x, z: b.z, hw: 3.8, hd: 3.6 }) as House)]) {
    if (h === pin && p !== best) continue
    if (Math.abs(h.x - s.x) > 45 || Math.abs(h.z - s.z) > 45 || !hits(s, p, h, 0.6)) continue
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const c = { x: h.x + a * (h.hw + 1.3), y: 0, z: h.z + b * (h.hd + 1.3) }
      if (dist2(s, c) < 0.7 || hits(s, c, h, 0.55)) continue
      const l = dist2(s, c) + dist2(c, p) - dist2(s, p); if (l < bd) { bd = l; best = c }
    }
  }
  return best
}

export class Brain {
  w: World; s: Soldier
  cmd: Cmd = emptyCmd()
  route: V3[] = []
  goal: Flag | null = null
  prey: Soldier | null = null
  private t = 0
  private aimT = 0; private aimId = -1; private errA = 0; private errP = 0; private errT = 0
  private hide = 0; private calm = 0
  private stuckT = 0; private last: V3 = { x: 0, y: 0, z: 0 }; private side = 0; private sideT = 0
  private rethink = 0
  private alarm = 0; private alarmAt: V3 | null = null
  private foe: Drone | null = null; private foeT = 0
  private hunt = -1; private patrol: V3 | null = null; private wait = 0
  defend = false
  /** A motor, amihez épp tart; ennyi ideig nem érdekli motor; mióta ül rajta. */
  want: Bike | null = null; private bikeCd = 0; private seekT = 0; private rideT = 0; private still = 0; private look = 0; private dodge = 0; private clear = true

  constructor(w: World, s: Soldier) { this.w = w; this.s = s }
  get skill() { return this.w.skill[this.s.team] }

  reset() {
    this.route = []; this.goal = null; this.prey = null; this.hide = 0; this.calm = 0; this.aimId = -1; this.rethink = 0; this.alarm = 0; this.hunt = -1; this.patrol = null; this.spot = null
    this.nadeT = 0; this.wait = this.w.rand() * 5; this.want = null; this.bikeCd = 0; this.rideT = 0
    this.cmd = emptyCmd(); this.cmd.yaw = this.s.yaw
    const sc = this.w.score(), mates = this.w.soldiers.filter(q => q.team === this.s.team && q !== this.s && q.brain?.defend && q.alive).length
    this.defend = sc[1 - this.s.team] >= 2 && mates < 3
  }
  hurtBy(by: Soldier, from: V3) {
    this.alarm = 4; this.alarmAt = { ...from }
    if (by.mode === 'foot') { this.s.aw[by.id] = Math.max(this.s.aw[by.id], 0.8) }
  }

  think(dt: number): Cmd {
    const c = this.cmd, s = this.s
    this.t += dt; this.alarm -= dt; this.calm -= dt; this.sideT -= dt; this.rethink -= dt; this.bikeCd -= dt
    c.mx = c.mz = c.up = 0; c.fire = c.ads = c.sprint = c.jump = c.use = c.reload = c.drone = false
    if (s.role === 'op' && s.mode === 'foot') {
      if (s.bike) { this.foot(dt); return c }
      if (this.rideT > 0) { const sd = side(s.team); s.camp = { x: s.pos.x, y: 0, z: sd * Math.max(s.pos.z * sd, this.w.base(s.team) + 35) }; this.w.terrain.push(s.camp, 0.5, 2); this.rideT = 0; this.bikeCd = 90; this.want = null; this.route = []; this.goal = null } // ahová vitték, ott táboroz
    }
    if (s.role === 'op' && this.operator(dt)) return c
    this.foot(dt)
    return c
  }

  // ---- gyalogos ----
  private foot(dt: number) {
    const { s, w, cmd: c } = this
    c.stance = 0
    c.weapon = this.armed()
    if (s.bike) { this.want = null; this.nadeT = 0; if (s.bike.driver === s) this.drive(s.bike, dt); else this.ride(s.bike, dt); return }
    if (this.rideT > 0) { this.rideT = 0; this.bikeCd = 60 + w.rand() * 40; this.route = []; this.rethink = 0; this.goal = null }
    if (this.nadeT > 0) { // gránátdobás folyamatban
      this.nadeT -= dt; c.weapon = 4; this.turn(this.nadeYaw, 0.35, dt, 9)
      c.ads = s.weapon === 4 && s.draw <= 0 && (!s.cook || s.cook < this.nadeHold); c.stance = 0
      if (s.mag[4] < this.nadeLeft) this.nadeT = 0
      return
    }
    for (const g of w.grenades) if (dist(g.pos, s.pos) < 9 && dist(g.pos, s.pos) > 0.1) { c.mz = 1; c.sprint = true; this.turn(yawTo(g.pos, s.pos), 0, dt, 10); return } // menekülés
    // 1. ellenséges katona
    let foe: Soldier | null = null, fd = 105
    for (const q of w.soldiers) if (q.team !== s.team && q.alive && w.time - s.seen[q.id] < 1.2) { const d = dist(q.pos, s.pos); if (d < fd) { fd = d; foe = q } }
    if (foe) {
      const e = eye(foe); e.y -= 0.35
      this.aim(e, foe.id, dt, fd)
      if (c.weapon === 1) { c.mz = 1; c.sprint = true; c.fire = fd < 2.2; return }
      if (this.aimT > 2 && fd > 13 && fd < 38 && s.mag[4] > 0 && w.rand() < dt * 0.25 * this.skill) { // megbújt ellenfél ellen gránát
        const v = Math.sqrt((fd * NADE.gravity) / Math.sin(2 * (0.35 + NADE.lift)))
        this.nadeT = 3.5; this.nadeLeft = s.mag[4]; this.nadeYaw = yawTo(s.pos, foe.pos) + (w.rand() - 0.5) * 0.12; this.nadeHold = clamp((v * 0.9 - NADE.vMin) / (NADE.vMax - NADE.vMin), 0.1, 1) * NADE.charge
      }
      c.stance = fd > 22 ? 1 : 0
      c.ads = fd > 18
      if (fd < 22) c.mx = Math.sin(this.t * 1.7 + s.id) * 0.8
      return
    }
    if (this.alarm > 0 && this.alarmAt) { this.turn(yawTo(s.pos, this.alarmAt), 0, dt, 5); if (this.alarm > 2.8) { c.stance = 1; return } }
    // 2. drónveszély
    let dr: Drone | null = null, dd = 95
    for (const d of w.drones) if (d.team !== s.team && !d.falling) { const l = dist(d.pos, s.pos); if (l < dd && (!d.landed || l < 16)) { dd = l; dr = d } }
    if (dr) {
      const known = dr.aw[s.id] >= 1, close = -((dr.vel.x * (dr.pos.x - s.pos.x) + dr.vel.y * (dr.pos.y - s.pos.y) + dr.vel.z * (dr.pos.z - s.pos.z)) / Math.max(1, dd))
      if (known && c.weapon !== 1 && dd < 70 && w.terrain.sight(eye(s), dr.pos) > 0.3) {
        const lead = dd / 800
        this.aim({ x: dr.pos.x + dr.vel.x * lead, y: dr.pos.y + dr.vel.y * lead, z: dr.pos.z + dr.vel.z * lead }, 1000 + dr.id, dt, dd)
        if (close > 14 && dd < 28) { c.mx = s.id % 2 ? 1 : -1; c.stance = 0; c.sprint = true }
        return
      }
      if (this.calm <= 0) {
        this.hide += dt
        if (this.hide < 6) { c.stance = 2; return }
        this.hide = 0; this.calm = 5
      }
      c.stance = 1
    } else this.hide = 0
    this.aimId = -1
    if (s.weapon === 3 && s.mag[3] < 35) c.reload = true
    this.objective(dt)
  }

  private nadeT = 0; private nadeLeft = 0; private nadeYaw = 0; private nadeHold = 0
  /** A legjobb tárgy, amihez még van lőszer. */
  private armed(): Slot { const s = this.s; return s.mag[3] + s.res[3] > 0 ? 3 : s.mag[2] + s.res[2] > 0 ? 2 : 1 }
  private objective(dt: number) {
    const { s, w, cmd: c } = this, sd = side(s.team)
    if (s.role === 'inf' && this.guard(dt)) { this.want = null; return }
    if (s.role === 'inf' && this.seek(dt)) return
    if (this.rethink <= 0) {
      this.rethink = 6 + w.rand() * 3
      const inside = s.pos.z * -sd > C.zone - 30
      // a közeli drónkezelő értékes célpont
      this.prey = null
      if (inside) for (const q of w.soldiers) if (q.team !== s.team && q.alive && q.role === 'op' && dist2(q.pos, s.pos) < 45 && (s.id + Math.floor(w.time / 40)) % 2) this.prey = q
      const own = w.flags.filter(f => f.home === s.team && f.up && !w.late), foe = w.flags.filter(f => f.home !== s.team && !f.up)
      if (this.defend && !own.length) this.defend = false
      const list = (s.role === 'op' || this.defend) && own.length ? own : foe
      let best: Flag | null = null, bd = 1e9
      for (const f of list) {
        const mates = w.soldiers.filter(q => q !== s && q.alive && q.team === s.team && q.brain.goal === f).length
        const d = dist2(f.pos, s.pos) + mates * 90 + (this.goal === f ? -60 : 0) + ((s.id * 37 + f.idx * 61) % 100)
        if (d < bd) { bd = d; best = f }
      }
      const to = this.prey?.pos ?? best?.pos
      if (to && (best !== this.goal || this.prey || !this.route.length)) this.route = path(w, s.pos, to, s.pos.z * -sd > -60 && Math.abs(s.pos.z) < C.zone ? 1 : 0.3, s.id + Math.floor(w.time / 60))
      this.goal = best
    }
    const f = this.goal
    if (!this.prey && f && dist2(f.pos, s.pos) < C.flagRadius - 0.8 && w.canUse(s, f)) { c.use = true; c.stance = 1; this.turn(this.t * 0.9, 0, dt, 1.5); return }
    if (!this.prey && f && f.up !== (f.home === s.team)) { this.rethink = 0; this.goal = null }
    const gap = C.zone + s.pos.z * sd // ennyire van az ellenséges hátország széle
    if (s.role === 'inf' && !w.assault[s.team] && gap < C.gather && gap > 25 && !this.prey) { // lapulva várja a többieket
      c.stance = 2; this.turn((sd > 0 ? 0 : Math.PI) + Math.sin(this.t * 0.4 + s.id) * 0.9, 0, dt, 2); return
    }
    this.follow(dt)
  }

  /** Hosszú út előtt motort keres a közelben, vagy felül egy társ mögé. true: épp odatart. */
  private seek(dt: number): boolean {
    const { s, w, cmd: c } = this, sd = side(s.team)
    if (this.want) {
      const b = this.want, l = dist2(b.pos, s.pos)
      if (!b.alive || !w.bikes.seat(b, s) || (this.seekT -= dt) < 0) { this.want = null; this.bikeCd = 25; this.route = []; this.rethink = 0; return false }
      if (w.bikes.near(s) === b && l < (b.truck ? 9 : C.bike.reach - 0.3)) { c.use = !s.useKey; return true }
      if (l < 12) { this.turn(yawTo(s.pos, around(w.terrain, s.pos, b.pos)) + (this.sideT > 0 ? this.side : 0), 0, dt, 8); c.mz = 1; this.unstick(dt) }
      else { if (!this.route.length) this.route = path(w, s.pos, b.pos, 0, s.id); this.follow(dt) }
      return true
    }
    if (this.bikeCd > 0 || s.pos.z * sd < Math.max(150, 230 - w.front[s.team])) return false
    this.bikeCd = 1 + w.rand()
    let bd = s.role === 'op' ? 230 : 95
    for (const b of w.bikes.list) if (b.alive && w.bikes.seat(b, s)) {
      const l = dist2(b.pos, s.pos), going = w.soldiers.filter(q => q !== s && q.alive && q.brain.want === b).length
      if (l + (b.driver ? 25 : 0) > bd || going + crew(b).length >= (b.truck ? 7 : 2) || (b.driver && (Math.abs(b.speed) > 1 || l > 35 || s.role === 'op'))) continue
      bd = l + (b.driver ? 25 : 0); this.want = b
    }
    if (!this.want) return false
    this.seekT = s.role === 'op' ? 75 : 30; this.route = []; return true
  }
  /** Le kell-e szállni: drón vagy ellenfél közeleg, vagy innen már gyalog, rejtve jobb. */
  private bail(b: Bike): 'now' | 'stop' | null {
    const { s, w } = this, sd = side(s.team), deep = -b.pos.z * sd, op = s.role === 'op' && b.driver === s
    for (const d of w.drones) if (d.team !== s.team && !d.landed && dist(d.pos, s.pos) < 32) { const l = dist(d.pos, s.pos), cl = -(d.vel.x * (d.pos.x - s.pos.x) + d.vel.y * (d.pos.y - s.pos.y) + d.vel.z * (d.pos.z - s.pos.z)) / Math.max(1, l); if (cl > 10 && (s.id + d.id) % 4 < 3 * this.skill) return 'now' }
    if (this.alarm > 3) return 'now'
    for (const q of w.soldiers) if (q.team !== s.team && q.alive && w.time - s.seen[q.id] < 1 && dist(q.pos, s.pos) < 90) return 'stop'
    if (op) return -deep < w.base(s.team) + 65 ? 'stop' : null // a drónkezelő a hátország elejéig megy
    return deep > Math.max(-50, w.front[s.team] - 110) || w.defenders.has(s.id) ? 'stop' : null
  }
  private drive(b: Bike, dt: number) {
    const { s, w, cmd: c } = this, T = w.terrain, sd = side(s.team)
    if (this.rideT === 0) { this.route = []; this.still = 0; this.dodge = 0 }
    this.rideT += dt; c.stance = 0
    const out = this.bail(b)
    if (out === 'now' || this.still > 3.5) { c.use = !s.useKey; return }
    if (out === 'stop') { c.mz = -1; if (b.speed < 2.5) c.use = !s.useKey; return }
    if (this.rideT < (b.truck ? 9 : 5) && (b.truck || !b.rider) && w.soldiers.some(q => q.alive && q.brain.want === b && dist2(q.pos, b.pos) < 30)) return // megvárja a társát
    if (!this.route.length) { const f = this.goal?.pos ?? w.flags.filter(f => f.home !== s.team)[s.id % C.flags].pos; this.route = path(w, b.pos, f, 0, s.id, true) }
    while (this.route.length > 1 && (dist2(this.route[0], b.pos) < 9 || dist2(this.route[1], b.pos) < dist2(this.route[0], this.route[1]))) this.route.shift()
    const to = this.route[0], way = yawTo(b.pos, to), onRoad = T.roadGap(b.pos.x, b.pos.z) < 2.2 && T.roadGap(to.x, to.z) < 2.2
    if ((this.look -= dt) <= 0) { // merre szabad az út
      this.look = 0.12
      const L = clamp(b.speed * 0.9, 6, 15), y = b.pos.y + 0.75, free = (h: number) => {
        for (const e of b.truck ? [-1.25, 1.25] : [-0.65, 0.65]) { const x = b.pos.x + Math.cos(h) * e, z = b.pos.z - Math.sin(h) * e, dx = -Math.sin(h), dz = -Math.cos(h), up = clamp((T.height(x + dx * L, z + dz * L) - T.height(x, z)) / L, -0.7, 0.7) + 0.03, n = Math.hypot(1, up); if (T.ray({ x, y, z }, { x: dx / n, y: up / n, z: dz / n }, L).t < L - 0.1) return false }
        return true
      }
      if (onRoad && !T.pit(b.pos.x, b.pos.z)) { this.dodge = 0; this.clear = true }
      else { this.clear = false; for (const o of [0, 0.25, -0.25, 0.5, -0.5, 0.85, -0.85, 1.3, -1.3]) { const v = this.dodge < 0 ? -o : o; if (free(way + v)) { this.dodge = v; this.clear = Math.abs(v) < 0.4; break } } }
    }
    const off = angDiff(way + this.dodge, b.yaw), v = Math.abs(off) > 0.9 ? 3 : Math.abs(off) > 0.35 ? (b.truck ? 5 : 7) : this.clear ? 30 : 6
    c.mx = clamp(-off * 2.4, -1, 1); c.mz = b.speed < v ? 1 : b.speed > v + 1.5 ? -1 : 0
    if (this.sideT > 0) { c.mz = -1; c.mx = -c.mx }
    c.yaw = b.yaw; c.pitch = 0; void sd
    if (Math.abs(b.speed) < 0.8) { this.still += dt; if (this.still > 1.2 && this.sideT < -1.5) this.sideT = 1 } else this.still = Math.max(0, this.still - dt * 0.5)
  }
  /** Utasként: kifelé figyel, lő, és a sofőrrel együtt száll le. */
  private ride(b: Bike, dt: number) {
    const { s, w, cmd: c } = this
    this.rideT += dt; c.stance = b.truck ? 1 : 0 // a platón guggolva
    this.still = Math.abs(b.speed) < 1 ? this.still + dt : 0
    const out = this.bail(b), human = b.driver?.human
    if (out === 'now' || (out === 'stop' && !human && Math.abs(b.speed) < 3) || (!b.driver && Math.abs(b.speed) < 4) || this.still > (human ? 6 : 9) + (b.truck ? 6 : 0) || (human && -b.pos.z * side(s.team) > C.zone - 120)) { c.use = !s.useKey; return }
    if (!armed(s)) { this.turn(b.yaw, 0, dt, 3); return }
    let foe: Soldier | null = null, fd = 105
    for (const q of w.soldiers) if (q.team !== s.team && q.alive && w.time - s.seen[q.id] < 1.2) { const d = dist(q.pos, s.pos); if (d < fd) { fd = d; foe = q } }
    if (foe) { const e = eye(foe); e.y -= 0.35; this.aim(e, foe.id, dt, fd); return }
    let dr: Drone | null = null, dd = 80
    for (const d of w.drones) if (d.team !== s.team && !d.falling && d.aw[s.id] >= 1) { const l = dist(d.pos, s.pos); if (l < dd) { dd = l; dr = d } }
    if (dr) { this.aim(dr.pos, 1000 + dr.id, dt, dd); return }
    this.aimId = -1; this.turn(b.yaw + Math.sin(this.t * 0.6 + s.id) * 0.9, 0, dt, 3)
  }

  /** Védekezés: true, ha a katonát erre jelölték ki. */
  private guard(dt: number): boolean {
    const { s, w, cmd: c } = this, sd = side(s.team)
    if (!w.defenders.has(s.id)) { if (this.spot) { this.spot = null; this.route = []; this.rethink = 0 } return false }
    if (this.rethink <= 0) {
      this.rethink = 3 + w.rand() * 2; this.prey = null
      let to: V3 | null = null, bd = 260
      {
        // ellenséges zászló a saját területen: a három legközelebbi leszedi
        for (const f of w.flags) if (f.home === s.team && f.up && !w.late) { const d = dist2(f.pos, s.pos); if (d < bd && w.soldiers.filter(q => q !== s && q.alive && q.team === s.team && q.role === 'inf' && dist2(q.pos, f.pos) < d).length < C.strip) { bd = d; to = f.pos; this.goal = f } }
        if (!to) this.goal = null
        // betörő, akit a csapat az imént látott, vagy aki épp zászlót tűz ki
        if (!to) for (const q of w.soldiers) if (q.team !== s.team && q.alive && q.pos.z * sd > 0) {
          const d = dist2(q.pos, s.pos); if (d > bd) continue
          if (q.useFlag >= 0 || w.soldiers.some(o => o.team === s.team && o.alive && w.time - o.seen[q.id] < 5) || w.drones.some(o => o.team === s.team && w.time - o.seen[q.id] < 5)) { bd = d; to = q.pos; this.prey = q }
        }
      }
      if (!to) { // állás: néhányan a zászlóknál, a többiek a front és a hátország között
        if (!this.spot || w.time - this.spotFor > 60) {
          this.spotFor = w.time
          const f = w.flags.filter(q => q.home === s.team)[s.id % C.flags], R = () => (w.rand() - 0.5) * 2, near = (s.id >> 1) % 12 < C.guards
          for (let i = 0; i < 20; i++) {
            const x = near ? f.pos.x + R() * 22 : clamp(s.pos.x + R() * 130, -C.halfW + 20, C.halfW - 20), z = near ? f.pos.z + R() * 22 : sd * clamp(90 - w.front[s.team] + w.rand() * 200, 60, C.zone - 40)
            this.spot = { x, y: 0, z }; if (w.terrain.isFree(x, z, 1.5) && !w.terrain.inside(this.spot, 1)) break
          }
        }
        to = this.spot!
      }
      if (dist2(to, s.pos) < 5) this.route = []
      else if (!this.route.length || dist2(this.route[this.route.length - 1], to) > 8) this.route = path(w, s.pos, to, 0.2, s.id)
    }
    const f = this.goal
    if (f && dist2(f.pos, s.pos) < C.flagRadius - 0.8 && w.canUse(s, f)) { c.use = true; c.stance = 1; this.turn(this.t * 0.9, 0, dt, 1.5); return true }
    if (this.route.length) this.follow(dt)
    else { c.stance = 1; this.turn((sd > 0 ? 0 : Math.PI) + Math.sin(this.t * 0.4 + s.id) * 1.5, 0, dt, 2) }
    return true
  }
  private spot: V3 | null = null; private spotFor = -1

  private follow(dt: number) {
    const { s, w, cmd: c } = this, T = w.terrain
    while (this.route.length > 1 && dist2(this.route[0], s.pos) < 9) this.route.shift()
    const p = this.route[0]
    if (!p) { this.rethink = Math.min(this.rethink, 0.5); return }
    if (this.route.length === 1 && dist2(p, s.pos) < (this.goal && dist2(this.goal.pos, p) < 1 ? 1.4 : 3.2)) { this.route = []; this.rethink = Math.min(this.rethink, 0.3); return }
    this.turn(yawTo(s.pos, around(T, s.pos, p)) + (this.sideT > 0 ? this.side : 0), 0, dt, 6)
    c.mz = 1
    const f = T.sample(T.forest, s.pos.x, s.pos.z)
    const deep = -s.pos.z * side(s.team)
    const rush = w.assault[s.team] && deep > C.zone - C.gather - 40
    c.sprint = (rush || (deep < C.zone && (f < 0.4 || deep < w.front[s.team] - 120))) && c.stance === 0 // rohamban és a saját vonalak mögött erdőben is fut
    if (s.pos.z * -side(s.team) > C.zone && s.role === 'inf' && this.route.length < 3 && !rush) c.stance = 1
    this.unstick(dt)
  }
  private unstick(dt: number) {
    const { s, w, cmd: c } = this
    this.stuckT += dt
    if (this.stuckT > 1.2) {
      if (dist2(this.last, s.pos) < 0.6) { this.side = (w.rand() < 0.5 ? -1 : 1) * 1.4; this.sideT = 1.1; c.jump = true }
      this.last = { ...s.pos }; this.stuckT = 0
    }
  }

  private turn(yaw: number, pitch: number, dt: number, rate: number) {
    const c = this.cmd, k = Math.min(1, dt * rate)
    c.yaw += angDiff(yaw, c.yaw) * k; c.pitch += (pitch - c.pitch) * k
  }
  private aim(p: V3, id: number, dt: number, d: number) {
    const { s, w, cmd: c } = this, sk = this.skill
    if (this.aimId !== id) { this.aimId = id; this.aimT = 0 }
    this.aimT += dt; this.errT -= dt
    if (this.errT <= 0) {
      this.errT = 0.35
      const e = ((0.075 / (1 + this.aimT * 1.1) + 0.012) * (id >= 1000 ? 1.9 : 1)) / sk
      this.errA = (w.rand() - 0.5) * 2 * e; this.errP = (w.rand() - 0.5) * 1.4 * e
    }
    const e = eye(s), yaw = yawTo(e, p), pitch = Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z))
    this.turn(yaw + this.errA, pitch + this.errP, dt, 7 * sk)
    const off = Math.abs(angDiff(yaw, c.yaw)) + Math.abs(pitch - c.pitch)
    c.fire = this.aimT > 0.45 / sk && off < 0.1 && (this.t * 1.3 + s.id * 0.37) % 1 < (d < 25 ? 0.85 : 0.5) && (s.weapon !== 2 || (this.t * 4) % 1 < 0.5)
  }

  // ---- drónkezelő; true = a drón mód foglalkoztatja ----
  private operator(dt: number): boolean {
    const { s, w, cmd: c } = this, T = w.terrain, sk = this.skill
    let threat: Soldier | null = null
    for (const q of w.soldiers) if (q.team !== s.team && q.alive) {
      const d = dist2(q.pos, s.pos), loud = q.speed > 4.5 ? 26 : q.speed > 2.6 ? 17 : q.speed > 0.4 ? 7 : 2.5
      if (d < loud || (d < 60 && w.time - q.firedAt < 0.4)) threat = q
    }
    if (threat && w.rand() < dt * 2.2 * sk) { this.alarm = 4; this.alarmAt = { ...threat.pos }; this.wait = 5 }
    const own = w.flags.filter(f => f.home === s.team && f.up && !w.late)
    const ops = w.soldiers.filter(q => q.team === s.team && q.role === 'op' && q.alive && !q.human)
    const near = own.length >= 2 ? own.map(f => ops.reduce((a, b) => (dist2(a.pos, f.pos) < dist2(b.pos, f.pos) ? a : b))) : []
    const fix = near[0] === s
    if (s.mode === 'drone') {
      if (this.alarm > 0 || (fix && this.hunt < 0 && s.drone)) { c.drone = true; return true }
      if (s.drone) this.fly(s.drone, dt, sk)
      else c.yaw = s.yaw
      return true
    }
    this.wait -= dt
    if (this.alarm > 0 || fix) return false
    let foe = false
    for (const q of w.soldiers) if (q.team !== s.team && w.time - s.seen[q.id] < 1.5) foe = true
    if (foe) return false
    if (this.want && this.seek(dt)) { c.stance = 0; return true }
    // vissza a fedezékbe, aztán indítás
    const post = s.camp ?? T.posts.filter(p => p.team === s.team).reduce((a, b) => (dist2(a, s.pos) < dist2(b, s.pos) ? a : b)), back = s.camp ? 0 : 1.5
    if (dist2(post, s.pos) > 5) { if (this.goal || !this.route.length) { this.goal = null; this.route = path(w, s.pos, { x: post.x, y: 0, z: post.z + side(s.team) * back }, 0, 1) } c.stance = 0; this.follow(dt); return true }
    // ha a front messze előrement, járművel utánamegy
    if (s.pos.z * side(s.team) > w.base(s.team) + 150 && this.wait < 0.3 && this.seek(dt)) { c.stance = 0; return true }
    this.goal = null; this.route = []
    c.stance = 1
    this.turn(this.t * 0.7, 0, dt, 2)
    if (s.droneCd <= 0 && this.wait <= 0) { c.drone = true; this.landing = this.rested = false; this.hunt = -1; this.patrol = null; this.wait = 0.5 + w.rand() * 1.5 } // emberi reakcióidő
    return true
  }

  private landing = false; private rested = false
  /** Földön várakozás: mozgásra felszáll, közeli ellenségnél robbant. true = tovább vár. */
  private ambush(d: Drone) {
    const { s, w, cmd: c } = this
    this.landing = false; this.rested = true
    for (const q of w.soldiers) if (q.team !== s.team && q.alive && dist(q.pos, d.pos) < 5 && w.time - d.motion < 1) { c.fire = true; return true }
    const seen = w.soldiers.some(q => q.team !== s.team && q.alive && w.time - d.seen[q.id] < 0.5)
    if (seen || w.time - d.landedAt > 80) { c.up = 1; return false }
    return true
  }

  private fly(d: Drone, dt: number, sk: number) {
    const { s, w, cmd: c } = this, T = w.terrain, sd = side(s.team)
    // hőkamera: ha gyanús mozgást lát, és a napszak engedi
    const hint = this.hunt < 0 && w.day.heat > 0.5 && d.battery > 25 && w.soldiers.some(q => q.team !== s.team && q.alive && d.aw[q.id] > 0.3)
    c.use = d.thermal ? !hint && d.aw.every(a => a < 0.05) : hint
    // célpontválasztás
    if (d.landed && this.ambush(d)) return
    let t = this.hunt >= 0 ? w.soldiers[this.hunt] : null
    if (t && (!t.alive || w.time - d.seen[t.id] > 3)) { t = null; this.hunt = -1; this.aimT = 0 }
    if (!t) {
      let bd = 1e9
      for (const q of w.soldiers) if (q.team !== s.team && q.alive && w.time - d.seen[q.id] < 0.4 && !w.terrain.inside(q.pos)) { const l = dist(q.pos, d.pos); if (l < bd) { bd = l; t = q; this.hunt = q.id; this.aimT = 0 } }
      // egy társ drónja által jelzett célpont felé fordul
      if (!t) for (const o of w.drones) if (o !== d && !o.falling && o.team === d.team) for (const q of w.soldiers)
        if (q.team !== s.team && q.alive && w.time - o.seen[q.id] < 1 && dist2(q.pos, d.pos) < 260 && q.pos.z * sd > -C.signalFade - Math.max(0, w.front[s.team])) this.patrol = { ...q.pos }
    }
    if (t) {
      this.aimT += dt; this.errT -= dt
      if (this.errT <= 0) { this.errT = 0.5; const e = 0.12 / sk; this.errA = (w.rand() - 0.5) * 2 * e; this.errP = (w.rand() - 0.5) * e }
      const L = dist(d.pos, t.pos), q = { x: t.pos.x - Math.sin(heading(t)) * t.speed * L / 30, y: t.pos.y + 0.7, z: t.pos.z - Math.cos(heading(t)) * t.speed * L / 30 }
      const hor = Math.hypot(q.x - d.pos.x, q.z - d.pos.z)
      this.turn(yawTo(d.pos, q) + this.errA, Math.atan2(q.y - d.pos.y, hor) + this.errP, dt, 4 * sk)
      if (this.aimT < 0.7 / sk) return
      c.mz = L < 18 ? 0.75 : 1
      if (dist(d.pos, { x: t.pos.x, y: t.pos.y + 0.7, z: t.pos.z }) < 3.6) c.fire = true
      return
    }
    // közeli ellenséges drón: rárepül és felrobbantja, de csak rövid ideig üldözi
    this.foeT -= dt
    if (this.foe && (!this.foe.alive || this.foe.falling || this.foeT < 0 || dist(this.foe.pos, d.pos) > 90)) { this.foe = null; this.foeT = 10 + w.rand() * 10 }
    if (!this.foe && this.foeT <= 0 && !this.landing) {
      this.foeT = 0.3
      for (const q of w.drones) if (q.team !== d.team && !q.falling && !q.landed && dist(q.pos, d.pos) < 60 && Math.abs(angDiff(yawTo(d.pos, q.pos), d.yaw)) < 0.9 && T.sight(d.pos, q.pos) > 0 && w.rand() < 0.3 * sk) { this.foe = q; this.foeT = 5; break }
    }
    if (this.foe) {
      const L = dist(this.foe.pos, d.pos), k = L / 40, q = { x: this.foe.pos.x + this.foe.vel.x * k, y: this.foe.pos.y + this.foe.vel.y * k, z: this.foe.pos.z + this.foe.vel.z * k }
      this.turn(yawTo(d.pos, q), Math.atan2(q.y - d.pos.y, Math.hypot(q.x - d.pos.x, q.z - d.pos.z)), dt, 4 * sk); c.mz = 1; if (L < C.airKill * 0.75) c.fire = true
      return
    }
    // járőrözés a saját térfél fölött
    if (!this.patrol || dist2(this.patrol, d.pos) < 14) {
      const depth = d.battery > C.battery * 0.75 && !this.patrol ? 250 + w.rand() * 250 : w.rand() < 0.2 ? C.zone + w.rand() * (C.safe - 40) : -30 + w.rand() * (C.zone - 40)
      const fr = w.front[s.team], lead = w.att === s.team && w.rand() < 0.6 // a támadókat az előretolt vonalnál segíti
      this.patrol = { x: clamp((this.patrol?.x ?? s.pos.x) + (w.rand() - 0.5) * 420, -C.halfW + 30, C.halfW - 30), y: 0, z: sd * (lead ? -fr - C.signalFade + w.rand() * 90 : depth) }
    }
    // fogyó akkuval leszáll, és lesben vár
    if (d.battery < 45 && d.battery > 15 && !this.rested && d.pos.z * sd > 20 && d.pos.z * sd < C.zone - 40 && T.isFree(d.pos.x, d.pos.z, 3) && T.sample(T.forest, d.pos.x, d.pos.z) < 0.5) this.landing = true
    if (this.landing) { c.up = -1; if (T.inCanopy(d.pos)) this.landing = false; return }
    const ahead = 14, f = { x: d.pos.x - Math.sin(c.yaw) * ahead, z: d.pos.z - Math.cos(c.yaw) * ahead }
    const want = Math.max(T.height(d.pos.x, d.pos.z), T.height(f.x, f.z)) + 26 + (s.id % 5) * 3
    this.turn(yawTo(d.pos, this.patrol), 0, dt, 1.8)
    c.mz = dist2(this.patrol, d.pos) > 260 ? 1 : 0.55
    c.up = clamp((want - d.pos.y) * 0.25, -2, 2)
  }
}
