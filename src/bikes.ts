import { C, side } from './config.ts'
import { clamp, dist, dist2, lerp, smooth, v3, type V3 } from './terrain.ts'
import { angDiff, type Cmd, type Soldier, type World } from './sim.ts'

/**
 * Jármű: motorkerékpár (sofőr, mögötte egy társ) vagy platós kocsi (truck: sofőr, anyósülés és a platón ülők, `bed`). A yaw a katonákéval azonos értelmű (0: -z felé néz).
 */
export type Bike = {
  id: number; truck: boolean; bed: Soldier[]; home: 0 | 1; pos: V3; yaw: number; pitch: number; speed: number; steer: number; lean: number; vy: number; ground: boolean; dist: number
  driver: Soldier | null; rider: Soldier | null
  /** Eldőlt; felrobbant (alive = false); hátralévő idő a pótlásig; mióta gurul sofőr nélkül; mióta nem ült rajta senki. */
  down: boolean; alive: boolean; back: number; free: number; idle: number; used: boolean; swerve: number
}

const spec = (b: Bike) => (b.truck ? C.truck : C.bike)
/** A kocsi félszélessége, félhossza, a plató magassága. */
export const TRUCK = { hw: 1, hl: 2.55, bed: 0.98 }
/** Mindenki, aki rajta ül. */
export const crew = (b: Bike): Soldier[] => [b.driver, b.rider, ...b.bed].filter(s => s !== null)
/** Lőhet-e onnan, ahol ül: a motor utasa és a platón ülők igen, a vezető és az anyósülés nem. */
export const armed = (s: Soldier) => !s.bike || (s.bike.truck ? s.bike.bed.includes(s) : s.bike.driver !== s)
export class Bikes {
  w: World; list: Bike[] = []; private cmd = new Map<number, Cmd>()
  constructor(w: World) {
    this.w = w
    for (let id = 0; id < C.bike.count + C.truck.count; id++) {
      const b: Bike = { id, truck: id >= C.bike.count, bed: [], home: (id % 2) as 0 | 1, pos: v3(), yaw: 0, pitch: 0, speed: 0, steer: 0, lean: 0, vy: 0, ground: true, dist: 0, driver: null, rider: null, down: false, alive: true, back: 0, free: 0, idle: 0, used: false, swerve: 0 }
      this.list.push(b); this.place(b)
    }
  }
  /** Véletlen hely az egyik út mentén, a motor saját térfelén. */
  private place(b: Bike) {
    const [lo, hi] = this.band(b)
    const { w } = this, T = w.terrain, sd = side(b.home); let best = T.roads[0][0], bs = -1e9, yaw = 0
    for (let t = 0, n = 0; t < 400 && n < 30; t++) {
      const L = T.roads[Math.floor(w.rand() * T.roads.length)], i = 1 + Math.floor(w.rand() * (L.length - 2)), p = L[i]
      const z = p.z * sd; if (z < lo || z > hi) continue
      n++; let s = w.rand() * 30 + (z > w.base(b.home) - 60 ? 25 : 0) // többségük a hátországi utakon
      for (const o of this.list) if (o !== b && o.alive) s += Math.min(0, dist2(o.pos, p) - 110)
      for (const q of w.soldiers) if (q.alive && q.human) s += Math.min(0, dist2(q.pos, p) - 70) // nem a játékos szeme előtt
      const y = Math.atan2(L[i - 1].x - L[i + 1].x, L[i - 1].z - L[i + 1].z), at = v3(p.x + Math.cos(y) * 2.6, p.y, p.z - Math.sin(y) * 2.6)
      if (b.truck) for (const k of [-1.6, 0, 1.6]) { const q = v3(at.x - Math.sin(y) * k, T.height(at.x, at.z), at.z - Math.cos(y) * k), o = { ...q }; T.push(q, 1.4, 1.6); if (Math.hypot(q.x - o.x, q.z - o.z) > 0.01) s -= 300 }
      if (s > bs) { bs = s; best = p; yaw = Math.atan2(L[i - 1].x - L[i + 1].x, L[i - 1].z - L[i + 1].z) }
    }
    const a = !b.truck && w.rand() < 0.5 ? -1 : 1, out = b.truck ? 2.6 : 1.9; if (a < 0) yaw += Math.PI
    b.pos.x = best.x + Math.cos(yaw) * out; b.pos.z = best.z - Math.sin(yaw) * out; b.pos.y = T.floor(v3(b.pos.x, best.y + 2, b.pos.z))
    Object.assign(b, { yaw: yaw + (b.truck ? 0 : (w.rand() - 0.5) * 0.5), pitch: 0, speed: 0, steer: 0, lean: 0, vy: 0, ground: true, driver: null, rider: null, bed: [], down: false, alive: true, back: 0, free: 0, idle: 0, used: false })
    if (b.truck) this.tilt(b, 1)
  }

  /** Milyen messze állhat a pálya közepétől a saját oldal felé: a sáv a fronttal együtt tolódik, előre és hátra is. */
  band(b: Bike): [number, number] {
    const f = this.w.front[b.home], edge = this.w.base(b.home)
    return [b.truck ? edge - 20 : Math.min(120 - f, C.zone - 20), Math.min(edge + 230, C.zone + C.safe)]
  }
  /** A fronttól lemaradt vagy túl közel került álló járművet átviszi a mostani sávba, ha senki sincs a közelében. */
  private follow(b: Bike) {
    const [lo, hi] = this.band(b), z = b.pos.z * side(b.home); if (z > lo - 50 && z < hi + 50) return false
    const near = (p: V3, r: number) => dist2(p, b.pos) < r
    if (this.w.soldiers.some(s => s.alive && near(s.pos, s.human ? 160 : 50)) || this.w.drones.some(d => near(d.pos, 160))) return false
    this.place(b); return true
  }

  /** Melyik motorra szállhatna fel most: üresre sofőrnek, társ mögé utasnak. */
  near(s: Soldier): Bike | null {
    if (s.bike || !s.alive) return null
    let best: Bike | null = null, bd = C.bike.reach
    for (const b of this.list) if (b.alive && this.seat(b, s) && Math.abs(b.pos.y - s.pos.y) < 2) { const d = this.gap(b, s.pos) * (b.truck ? C.bike.reach / C.truck.reach : 1); if (d < bd) { bd = d; best = b } }
    return best
  }
  /** Van-e hely a motoron ennek a katonának. */
  seat(b: Bike, s: Soldier) { return Math.abs(b.speed) < 3 && crew(b).every(q => q.team === s.team) && (b.truck || !b.driver || !b.rider) }
  /** Távolság a járműtől: a motornál a közepétől, a kocsinál a karosszériától. */
  gap(b: Bike, p: V3) { if (!b.truck) return dist2(b.pos, p); const [x, k] = this.local(b, p); return Math.hypot(Math.max(0, Math.abs(x) - TRUCK.hw), Math.max(0, Math.abs(k) - TRUCK.hl)) }
  /** Helyi koordináták: jobbra, előre. */
  private local(b: Bike, p: V3): [number, number] { const x = p.x - b.pos.x, z = p.z - b.pos.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw); return [x * c - z * s, -x * s - z * c] }
  /** Melyik ülésre szállna: a kocsinál az számít, melyik oldalánál áll; a botok a volánhoz, aztán a platóra ülnek. */
  which(b: Bike, s: Soldier): 'driver' | 'rider' | 'bed' {
    if (!b.truck) return b.driver ? 'rider' : 'driver'
    const [x, k] = this.local(b, s.pos)
    if (!s.human) return b.driver ? 'bed' : 'driver'
    return k < -0.3 ? 'bed' : x < 0 ? (!b.driver ? 'driver' : !b.rider ? 'rider' : 'bed') : !b.rider ? 'rider' : !b.driver ? 'driver' : 'bed'
  }
  /** A kocsi tömör: kitolja magából azt, aki nekimegy. */
  block(p: V3, rad: number, self?: Bike) {
    for (const b of this.list) if (b.truck && b !== self && Math.abs(b.pos.x - p.x) < 5 && Math.abs(b.pos.z - p.z) < 5 && p.y < b.pos.y + 1.4) {
      const [x, k] = this.local(b, p), ox = TRUCK.hw + rad - Math.abs(x), ok = TRUCK.hl + rad - Math.abs(k); if (ox <= 0 || ok <= 0) continue
      const s = Math.sin(b.yaw), c = Math.cos(b.yaw), dx = ox < ok ? Math.sign(x || 1) * ox : 0, dk = ox < ok ? 0 : Math.sign(k || 1) * ok
      p.x += dx * c - dk * s; p.z += -dx * s - dk * c
    }
  }
  /** Nekiment-e egy drón a kocsinak. */
  struck(p: V3) { return this.list.some(b => b.truck && b.alive && p.y > b.pos.y && p.y < b.pos.y + 2.2 && this.gap(b, p) < 0.3) }
  board(s: Soldier, b: Bike) {
    const at = this.which(b, s); if (at === 'bed') { if (s.human) b.bed.unshift(s); else b.bed.push(s) } // a játékos elöl áll, hogy kilásson
    else b[at] = s
    s.bike = b; b.down = false; b.free = 0; b.idle = 0; b.used = true; s.useFlag = -1; s.use = 0; s.reload = 0; s.cook = 0; s.stance = 0
    this.sit(b); this.w.events.push({ t: 'bike', bike: b, who: s, what: 'on' })
  }
  /** Leszállás; menet közben leugrás, ami nagy sebességnél fáj. thrown: a motor dobta le. */
  leave(s: Soldier, how: 'off' | 'thrown' | 'dead') {
    const b = s.bike; if (!b) return
    const v = Math.abs(b.speed), i = b.bed.indexOf(s), sideways = b.driver === s || i % 2 === 0 ? -1 : 1, far = b.truck ? 1.5 : 0.9, back = i < 0 ? 0 : 1.6
    if (b.driver === s) { b.driver = null; this.cmd.delete(b.id) } if (b.rider === s) b.rider = null; if (i >= 0) b.bed.splice(i, 1)
    s.bike = null; s.speed = 0
    if (!crew(b).length) b.idle = 0
    if (how === 'dead') return
    const rx = Math.cos(b.yaw) * sideways, rz = -Math.sin(b.yaw) * sideways, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw)
    if (b.truck) { s.pos.x = b.pos.x - fx * back; s.pos.z = b.pos.z - fz * back }
    s.pos.x += rx * far; s.pos.z += rz * far; s.pos.y = Math.max(s.pos.y, this.w.terrain.height(s.pos.x, s.pos.z)); this.w.terrain.push(s.pos, 0.35, 1.6)
    if (v < 4 && how === 'off') { if (!b.driver && !b.truck) b.speed = 0; s.vy = 0; s.ground = true; this.w.events.push({ t: 'bike', bike: b, who: s, what: 'off' }); return }
    const f = how === 'thrown' ? 0.9 : 0.5, l = Math.hypot(fx * f + rx * 0.7, fz * f + rz * 0.7)
    s.dx = (fx * f + rx * 0.7) / l; s.dz = (fz * f + rz * 0.7) / l
    s.tumble = C.tumble.time; s.vy = 2.4; s.ground = false; s.stance = 2
    this.w.events.push({ t: 'tumble', who: s })
    const hurt = how === 'thrown' ? 6 + v * 2.2 : (v - 10) * 1.8
    if (hurt > 1) this.w.hurt(s, hurt, null, 'bike', { ...b.pos })
  }
  /** Sofőr szándéka a következő lépéshez. */
  steer(s: Soldier, c: Cmd) { if (s.bike?.driver === s) this.cmd.set(s.bike.id, { ...c }) }
  /** Robbanás: a közeli motor megsemmisül, aki túlélte, leesik róla. */
  blast(at: V3, R: number) {
    for (const b of this.list) if (b.alive && Math.hypot(this.gap(b, at), at.y - b.pos.y - (b.truck ? 1 : 0.6)) < R) {
      b.speed *= 0.4; for (const s of crew(b)) this.leave(s, 'thrown')
      b.alive = false; b.down = true; b.speed = 0; b.back = spec(b).back; this.w.events.push({ t: 'bike', bike: b, who: null, what: 'boom' })
    }
  }
  private fall(b: Bike) {
    if (b.down) return
    this.w.events.push({ t: 'bike', bike: b, who: null, what: 'fall' })
    if (b.truck) { // a kocsi nem borul fel, de a platóról lerepülnek, a fülkében megsérülnek
      const v = Math.abs(b.speed); for (const s of [...b.bed]) this.leave(s, 'thrown')
      for (const s of crew(b)) this.w.hurt(s, 5 + v * 2, null, 'bike', { ...b.pos })
      return
    }
    b.down = true
    for (const s of crew(b)) this.leave(s, 'thrown')
  }
  /** A kocsi a talaj lejtéséhez igazodik. */
  private tilt(b: Bike, k: number) {
    const T = this.w.terrain, p = b.pos, s = Math.sin(b.yaw), c = Math.cos(b.yaw), h = (x: number, f: number) => T.height(p.x + x * c - f * s, p.z - x * s - f * c)
    b.pitch += (Math.atan2(h(0, 1.6) - h(0, -1.6), 3.2) - b.pitch) * k; b.lean += (Math.atan2(h(0.85, 0) - h(-0.85, 0), 1.7) - b.lean) * k
  }
  /** Az utasok a járművel együtt mozognak. */
  private sit(b: Bike) {
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = -fz, rz = fx
    if (b.truck) {
      const put = (s: Soldier | null, x: number, k: number, up: number) => { if (!s) return
        s.pos.x = b.pos.x + rx * x + fx * k; s.pos.z = b.pos.z + rz * x + fz * k; s.pos.y = b.pos.y + up + k * Math.sin(b.pitch) + x * Math.sin(b.lean); s.speed = Math.abs(b.speed); s.vy = 0; s.ground = true; if (up < 0.9) s.stance = 0 }
      put(b.driver, -0.42, 0.2, 0.3); put(b.rider, 0.42, 0.2, 0.3)
      b.bed.forEach((s, i) => put(s, [-0.6, 0.6, 0][i % 3], -0.9 - (Math.floor(i / 3) % 4) * 0.45, TRUCK.bed))
      return
    }
    for (const [s, k, up] of [[b.driver, -0.12, 0], [b.rider, -0.72, 0.1]] as const) if (s) {
      s.pos.x = b.pos.x + fx * k; s.pos.z = b.pos.z + fz * k; s.pos.y = b.pos.y + up; s.speed = Math.abs(b.speed); s.stance = 0; s.vy = 0; s.ground = true
    }
  }

  step(dt: number) {
    const { w } = this, T = w.terrain
    for (const b of this.list) {
      if (!b.alive) { if ((b.back -= dt) <= 0) this.place(b); continue }
      const K = spec(b), c = b.driver ? this.cmd.get(b.id) : undefined, p = b.pos
      if (!b.driver && !b.rider && !b.bed.length) {
        b.idle += dt // az elhagyott jármű helyett idővel új kerül az út mellé
        if (!b.used && b.idle > 5) { if (this.follow(b)) continue; b.idle = 0 }
        if (b.used && b.idle > K.lost && !w.soldiers.some(s => s.human && s.alive && dist2(s.pos, p) < 90)) { this.place(b); continue }
        if (!b.speed && b.ground) { p.y = T.floor(p); b.steer = 0; if (!b.truck) b.lean = 0; b.free = 0; continue }
      }
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), was = Math.abs(b.speed)
      const road = smooth(4.5, 2.4, T.roadGap(p.x, p.z)), rise = T.height(p.x + fx * 1.5, p.z + fz * 1.5) - T.height(p.x - fx * 1.5, p.z - fz * 1.5)
      const max = lerp(K.off * lerp(1, 0.7, T.sample(T.forest, p.x, p.z)) * lerp(1, 0.35, T.sample(T.marsh, p.x, p.z)), K.road, road) * clamp(1 - (rise / 3) * 0.7, 0.35, 1.05)
      const gas = c ? c.mz : 0
      if (b.down) b.speed = Math.max(0, b.speed - 14 * dt)
      else if (gas > 0.1 && b.speed < max) b.speed = Math.min(max, b.speed + K.accel * gas * dt * (b.speed < 0 ? 3 : 1))
      else if (gas < -0.1) b.speed = b.speed > 0.2 ? Math.max(0, b.speed - K.brake * dt) : Math.max(-2.2, b.speed - 3 * dt)
      else b.speed -= Math.sign(b.speed) * Math.min(Math.abs(b.speed), (b.driver ? 2.2 : b.truck ? 1.1 : 1.7) * dt)
      if (b.speed > max) b.speed = Math.max(max, b.speed - 9 * dt)
      // sofőr nélkül egyre jobban imbolyog, aztán eldől
      if (!b.driver && !b.down && was > 0) { if (!b.free) b.swerve = w.rand() < 0.5 ? -1 : 1; b.free += dt; if (b.truck) { if (b.free > K.roll) b.speed *= Math.exp(-dt * 2); if (Math.abs(b.speed) < 0.3) { b.speed = 0; b.free = 0 } } else if (b.free > K.roll || (b.free > 0.6 && Math.abs(b.speed) < 2.2)) this.fall(b) }
      const want = c ? clamp(c.mx, -1, 1) : b.down ? 0 : b.swerve * Math.min(0.55, b.free * 0.14) + Math.sin(b.free * (b.truck ? 1.7 : 5)) * (b.truck ? 0.3 : 0.12)
      b.steer += (want - b.steer) * Math.min(1, dt * (b.truck ? 4.5 : 7))
      const v = b.speed, turn = b.steer * clamp(Math.abs(v) / 3.5, 0, 1) * lerp(b.truck ? 1.15 : 2.1, b.truck ? 0.6 : 0.95, clamp(Math.abs(v) / K.road, 0, 1)) * Math.sign(v || 1)
      b.yaw -= turn * dt; if (!b.truck) b.lean += (-clamp(turn * Math.abs(v) * 0.045, -0.6, 0.6) - b.lean) * Math.min(1, dt * 8)
      const ox = p.x, oz = p.z, hx = -Math.sin(b.yaw), hz = -Math.cos(b.yaw)
      p.x += hx * v * dt; p.z += hz * v * dt
      const mx = p.x, mz = p.z
      if (b.truck) for (const o of [1.45, 0, -1.45]) { const q = v3(p.x + hx * o, p.y, p.z + hz * o), a = q.x, z = q.z; T.push(q, K.radius, 1.6); this.block(q, K.radius, b); p.x += q.x - a; p.z += q.z - z }
      else { T.push(p, K.radius, 1.2); this.block(p, K.radius) }
      p.x = clamp(p.x, -C.halfW, C.halfW); p.z = clamp(p.z, -C.zone - C.safe, C.zone + C.safe)
      const nx = p.x - mx, nz = p.z - mz, n = Math.hypot(nx, nz)
      if (n > 1e-4 && Math.abs(v) > 0.5) { // ütközés: szemből bukás, súrolva csak lassul
        const hit = -(nx * hx + nz * hz) / n * v
        if (hit > K.crash) { if (!b.truck) b.speed *= 0.3; this.fall(b); b.speed = 0 } else if (hit > 0) b.speed -= Math.sign(v) * Math.min(Math.abs(v), hit)
      }
      b.dist += Math.hypot(p.x - ox, p.z - oz) * Math.sign(v)
      const fl = T.floor(p); b.vy -= 12 * dt; p.y += b.vy * dt
      if (p.y <= fl || (b.ground && p.y - fl < 0.45)) { p.y = fl; b.vy = 0; b.ground = true } else b.ground = false
      if (b.truck) this.tilt(b, Math.min(1, dt * 9))
      else b.pitch += (Math.atan2(T.height(p.x + hx * 0.75, p.z + hz * 0.75) - T.height(p.x - hx * 0.75, p.z - hz * 0.75), 1.5) - b.pitch) * Math.min(1, dt * 10)
      if (b.rider && b.driver && b.rider.team !== b.driver.team) this.leave(b.rider, 'off')
      this.sit(b)
    }
  }
}
/** Merre halad valójában egy katona: motoron a motor iránya számít, nem a tekinteté. */
export const heading = (s: Soldier) => (s.bike ? s.bike.yaw : s.yaw)
export const facing = (b: Bike, to: V3) => angDiff(Math.atan2(b.pos.x - to.x, b.pos.z - to.z), b.yaw)
