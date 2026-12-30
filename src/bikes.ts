import { C, side } from './config.ts'
import { clamp, dist, dist2, lerp, smooth, v3, type V3 } from './terrain.ts'
import { angDiff, type Cmd, type Soldier, type World } from './sim.ts'

/** Motorkerékpár: a sofőr vezeti, mögötte egy társ ülhet. A yaw a katonákéval azonos értelmű (0: -z felé néz). */
export type Bike = {
  id: number; home: 0 | 1; pos: V3; yaw: number; pitch: number; speed: number; steer: number; lean: number; vy: number; ground: boolean; dist: number
  driver: Soldier | null; rider: Soldier | null
  /** Eldőlt; felrobbant (alive = false); hátralévő idő a pótlásig; mióta gurul sofőr nélkül; mióta nem ült rajta senki. */
  down: boolean; alive: boolean; back: number; free: number; idle: number; used: boolean; swerve: number
}

const K = C.bike
export class Bikes {
  w: World; list: Bike[] = []; private cmd = new Map<number, Cmd>()
  constructor(w: World) {
    this.w = w
    for (let id = 0; id < K.count; id++) {
      const b: Bike = { id, home: (id % 2) as 0 | 1, pos: v3(), yaw: 0, pitch: 0, speed: 0, steer: 0, lean: 0, vy: 0, ground: true, dist: 0, driver: null, rider: null, down: false, alive: true, back: 0, free: 0, idle: 0, used: false, swerve: 0 }
      this.list.push(b); this.place(b)
    }
  }
  /** Véletlen hely az egyik út mentén, a motor saját térfelén. */
  private place(b: Bike) {
    const { w } = this, T = w.terrain, sd = side(b.home); let best = T.roads[0][0], bs = -1e9, yaw = 0
    for (let t = 0; t < 30; t++) {
      const L = T.roads[Math.floor(w.rand() * T.roads.length)], i = 1 + Math.floor(w.rand() * (L.length - 2)), p = L[i]
      if (p.z * sd < 120) continue
      let s = w.rand() * 30 + (p.z * sd > C.zone - 60 ? 25 : 0) // többségük a hátországi utakon
      for (const o of this.list) if (o !== b && o.alive) s += Math.min(0, dist2(o.pos, p) - 110)
      for (const q of w.soldiers) if (q.alive && q.human) s += Math.min(0, dist2(q.pos, p) - 70) // nem a játékos szeme előtt
      if (s > bs) { bs = s; best = p; yaw = Math.atan2(L[i - 1].x - L[i + 1].x, L[i - 1].z - L[i + 1].z) }
    }
    const a = w.rand() < 0.5 ? 1 : -1; if (a < 0) yaw += Math.PI
    b.pos.x = best.x + Math.cos(yaw) * 1.9; b.pos.z = best.z - Math.sin(yaw) * 1.9; b.pos.y = T.floor(v3(b.pos.x, best.y + 2, b.pos.z))
    Object.assign(b, { yaw: yaw + (w.rand() - 0.5) * 0.5, pitch: 0, speed: 0, steer: 0, lean: 0, vy: 0, ground: true, driver: null, rider: null, down: false, alive: true, back: 0, free: 0, idle: 0, used: false })
  }

  /** Melyik motorra szállhatna fel most: üresre sofőrnek, társ mögé utasnak. */
  near(s: Soldier, reach = K.reach): Bike | null {
    if (s.role !== 'inf' || s.bike || !s.alive) return null
    let best: Bike | null = null, bd = reach
    for (const b of this.list) if (b.alive && this.seat(b, s) && Math.abs(b.pos.y - s.pos.y) < 2) { const d = dist2(b.pos, s.pos); if (d < bd) { bd = d; best = b } }
    return best
  }
  /** Van-e hely a motoron ennek a katonának. */
  seat(b: Bike, s: Soldier) { return Math.abs(b.speed) < 3 && (!b.driver ? !b.rider || b.rider.team === s.team : b.driver.team === s.team && !b.rider) }
  board(s: Soldier, b: Bike) {
    if (!b.driver) b.driver = s; else b.rider = s
    s.bike = b; b.down = false; b.free = 0; b.idle = 0; b.used = true; s.useFlag = -1; s.use = 0; s.reload = 0; s.cook = 0; s.stance = 0
    this.sit(b); this.w.events.push({ t: 'bike', bike: b, who: s, what: 'on' })
  }
  /** Leszállás; menet közben leugrás, ami nagy sebességnél fáj. thrown: a motor dobta le. */
  leave(s: Soldier, how: 'off' | 'thrown' | 'dead') {
    const b = s.bike; if (!b) return
    const v = Math.abs(b.speed), sideways = b.driver === s ? -1 : 1
    if (b.driver === s) b.driver = null; if (b.rider === s) b.rider = null
    s.bike = null; this.cmd.delete(b.id); s.speed = 0
    if (!b.driver && !b.rider) b.idle = 0
    if (how === 'dead') return
    const rx = Math.cos(b.yaw) * sideways, rz = -Math.sin(b.yaw) * sideways, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw)
    s.pos.x += rx * 0.9; s.pos.z += rz * 0.9; s.pos.y = Math.max(s.pos.y, this.w.terrain.height(s.pos.x, s.pos.z)); this.w.terrain.push(s.pos, 0.35, 1.6)
    if (v < 4 && how === 'off') { if (!b.driver) b.speed = 0; s.vy = 0; s.ground = true; this.w.events.push({ t: 'bike', bike: b, who: s, what: 'off' }); return }
    const f = how === 'thrown' ? 0.9 : 0.5, l = Math.hypot(fx * f + rx * 0.7, fz * f + rz * 0.7)
    s.dx = (fx * f + rx * 0.7) / l; s.dz = (fz * f + rz * 0.7) / l
    s.dive = C.dive.time; s.diveCd = C.dive.wait; s.diveSafe = this.w.time + C.dive.time + C.dive.safe; s.vy = 2.4; s.ground = false; s.stance = 2
    this.w.events.push({ t: 'dive', who: s })
    const hurt = how === 'thrown' ? 6 + v * 2.2 : (v - 10) * 1.8
    if (hurt > 1) this.w.hurt(s, hurt, null, 'bike', { ...b.pos })
  }
  /** Sofőr szándéka a következő lépéshez. */
  steer(s: Soldier, c: Cmd) { if (s.bike?.driver === s) this.cmd.set(s.bike.id, { ...c }) }
  /** Robbanás: a közeli motor megsemmisül, aki túlélte, leesik róla. */
  blast(at: V3, R: number) {
    for (const b of this.list) if (b.alive && dist(v3(b.pos.x, b.pos.y + 0.6, b.pos.z), at) < R) {
      const men = [b.driver, b.rider]; b.speed *= 0.4; for (const s of men) if (s) this.leave(s, 'thrown')
      b.alive = false; b.down = true; b.speed = 0; b.back = K.back; this.w.events.push({ t: 'bike', bike: b, who: null, what: 'boom' })
    }
  }
  private fall(b: Bike) {
    if (b.down) return
    b.down = true; this.w.events.push({ t: 'bike', bike: b, who: null, what: 'fall' })
    for (const s of [b.driver, b.rider]) if (s) this.leave(s, 'thrown')
  }
  /** Az utasok a motorral együtt mozognak. */
  private sit(b: Bike) {
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw)
    for (const [s, k, up] of [[b.driver, -0.12, 0], [b.rider, -0.72, 0.1]] as const) if (s) {
      s.pos.x = b.pos.x + fx * k; s.pos.z = b.pos.z + fz * k; s.pos.y = b.pos.y + up; s.speed = Math.abs(b.speed); s.stance = 0; s.vy = 0; s.ground = true
    }
  }

  step(dt: number) {
    const { w } = this, T = w.terrain
    for (const b of this.list) {
      if (!b.alive) { if ((b.back -= dt) <= 0) this.place(b); continue }
      const c = b.driver ? this.cmd.get(b.id) : undefined, p = b.pos
      if (!b.driver && !b.rider) {
        b.idle += dt // az elhagyott motor helyett idővel új kerül az út mellé
        if (b.used && b.idle > K.lost && !w.soldiers.some(s => s.human && s.alive && dist2(s.pos, p) < 90)) { this.place(b); continue }
        if (!b.speed && b.ground) { p.y = T.floor(p); b.steer = b.lean = 0; continue }
      }
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), was = Math.abs(b.speed)
      const road = smooth(4.5, 2.4, T.roadGap(p.x, p.z)), rise = T.height(p.x + fx * 1.5, p.z + fz * 1.5) - T.height(p.x - fx * 1.5, p.z - fz * 1.5)
      const max = lerp(K.off * lerp(1, 0.7, T.sample(T.forest, p.x, p.z)) * lerp(1, 0.35, T.sample(T.marsh, p.x, p.z)), K.road, road) * clamp(1 - (rise / 3) * 0.7, 0.35, 1.05)
      const gas = c ? c.mz : 0
      if (b.down) b.speed = Math.max(0, b.speed - 14 * dt)
      else if (gas > 0.1 && b.speed < max) b.speed = Math.min(max, b.speed + K.accel * gas * dt * (b.speed < 0 ? 3 : 1))
      else if (gas < -0.1) b.speed = b.speed > 0.2 ? Math.max(0, b.speed - K.brake * dt) : Math.max(-2.2, b.speed - 3 * dt)
      else b.speed -= Math.sign(b.speed) * Math.min(Math.abs(b.speed), (b.driver ? 2.2 : 1.7) * dt)
      if (b.speed > max) b.speed = Math.max(max, b.speed - 9 * dt)
      // sofőr nélkül egyre jobban imbolyog, aztán eldől
      if (!b.driver && !b.down && was > 0) { if (!b.free) b.swerve = w.rand() < 0.5 ? -1 : 1; b.free += dt; if (b.free > K.roll || (b.free > 0.6 && Math.abs(b.speed) < 2.2)) this.fall(b) }
      const want = c ? clamp(c.mx, -1, 1) : b.down ? 0 : b.swerve * Math.min(0.55, b.free * 0.14) + Math.sin(b.free * 5) * 0.12
      b.steer += (want - b.steer) * Math.min(1, dt * 7)
      const v = b.speed, turn = b.steer * clamp(Math.abs(v) / 3.5, 0, 1) * lerp(2.1, 0.95, clamp(Math.abs(v) / K.road, 0, 1)) * Math.sign(v || 1)
      b.yaw -= turn * dt; b.lean += (-clamp(turn * Math.abs(v) * 0.045, -0.6, 0.6) - b.lean) * Math.min(1, dt * 8)
      const ox = p.x, oz = p.z, hx = -Math.sin(b.yaw), hz = -Math.cos(b.yaw)
      p.x += hx * v * dt; p.z += hz * v * dt
      const mx = p.x, mz = p.z
      T.push(p, K.radius, 1.2); p.x = clamp(p.x, -C.halfW, C.halfW); p.z = clamp(p.z, -C.zone - C.safe, C.zone + C.safe)
      const nx = p.x - mx, nz = p.z - mz, n = Math.hypot(nx, nz)
      if (n > 1e-4 && Math.abs(v) > 0.5) { // ütközés: szemből bukás, súrolva csak lassul
        const hit = -(nx * hx + nz * hz) / n * v
        if (hit > K.crash) { b.speed *= 0.3; this.fall(b); b.speed = 0 } else if (hit > 0) b.speed -= Math.sign(v) * Math.min(Math.abs(v), hit)
      }
      b.dist += Math.hypot(p.x - ox, p.z - oz) * Math.sign(v)
      const fl = T.floor(p); b.vy -= 12 * dt; p.y += b.vy * dt
      if (p.y <= fl || (b.ground && p.y - fl < 0.45)) { p.y = fl; b.vy = 0; b.ground = true } else b.ground = false
      b.pitch += (Math.atan2(T.height(p.x + hx * 0.75, p.z + hz * 0.75) - T.height(p.x - hx * 0.75, p.z - hz * 0.75), 1.5) - b.pitch) * Math.min(1, dt * 10)
      if (b.rider && b.driver && b.rider.team !== b.driver.team) this.leave(b.rider, 'off')
      this.sit(b)
    }
  }
}
/** Merre halad valójában egy katona: motoron a motor iránya számít, nem a tekinteté. */
export const heading = (s: Soldier) => (s.bike ? s.bike.yaw : s.yaw)
export const facing = (b: Bike, to: V3) => angDiff(Math.atan2(b.pos.x - to.x, b.pos.z - to.z), b.yaw)
