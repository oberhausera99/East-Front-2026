// A négy tárgy szabályai: sebesség, sebzés, lőszer, kés, gránát.
import assert from 'node:assert'
import { World, emptyCmd, yawTo, type Cmd, type Soldier } from '../src/sim.ts'
import { C, NADE, WEAPONS, type Slot } from '../src/config.ts'
const w = new World(42), T = w.terrain, me = w.soldiers.find(s => s.team === 0 && s.role === 'inf')!, foe = w.soldiers.find(s => s.team === 1 && s.role === 'inf')!, op = w.soldiers.find(s => s.team === 1 && s.role === 'op')!
assert.equal(w.soldiers.filter(s => s.team === 0).length, 16); assert.equal(new Set(w.soldiers.map(s => s.name)).size, 32)
for (const s of w.soldiers) { s.brain.think = () => emptyCmd(); s.alive = false; s.respawn = 1e9 }
const cmds = new Map<number, Cmd>(); me.human = foe.human = op.human = true
const run = (n: number) => { for (let i = 0; i < n; i++) w.step(1 / 30, cmds) }
let spot = { x: 0, z: 0 }
find: for (let z = 60; z < 560; z += 5) for (let x = -330; x < 330; x += 5) {
  let ok = T.isFree(x, z, 26); const h = T.height(x, z)
  for (let r = 0; r <= 26 && ok; r += 2) for (const o of [-6, -3, 0, 3, 6]) if (Math.abs(T.height(x + o, z + r) - h) > 0.7 || T.treesNear(x + o, z + r).length) ok = false
  if (ok) { spot = { x, z }; break find }
}
assert(spot.z, 'nincs sík hely')
const put = (s: Soldier, dz: number, dx = 0) => { Object.assign(s, { alive: true, hp: 100, shield: 0, stance: 0, speed: 0, cook: 0, hurtAt: w.time, mag: WEAPONS.map(q => q.mag), res: WEAPONS.map(q => q.reserve), reload: 0, draw: 0, fireCd: 0, vy: 0, adsKey: false, fireKey: false }); Object.assign(s.pos, { x: spot.x + dx, z: spot.z + dz, y: T.height(spot.x + dx, spot.z + dz) }) }
const base = (weapon: Slot, o: Partial<Cmd> = {}): Cmd => ({ ...emptyCmd(), weapon, yaw: Math.PI, ...o })
// sebesség
const speed = (i: Slot) => { put(me, 0); cmds.set(me.id, base(i)); run(30); const z = me.pos.z; cmds.set(me.id, base(i, { mz: 1, sprint: true })); run(60); return +((me.pos.z - z) / 2).toFixed(2) }
const sp = { kés: speed(1), pisztoly: speed(2), géppuska: speed(3) }; console.log('futás m/s:', sp); assert(sp.kés > sp.pisztoly && sp.pisztoly > sp.géppuska)
// sebzés: hány találat kell
const shots = (i: Slot, aim: number) => { put(me, 0); put(foe, 8); cmds.set(foe.id, base(3)); cmds.set(me.id, base(i, { ads: true })); run(30); let n = 0
  for (let k = 0; k < 200 && foe.alive; k++) { me.bloom = 0; const e = { x: me.pos.x, y: me.pos.y + 1.65, z: me.pos.z }; cmds.set(me.id, base(i, { ads: true, stance: 0, fire: k % 2 === 0, yaw: yawTo(e, foe.pos), pitch: Math.atan2(foe.pos.y + aim - e.y, 8) })); w.events.length = 0; run(1); n += w.events.filter(e => e.t === 'hit' && e.by === me).length }
  const kill = w.events.find(e => e.t === 'kill'); assert(kill?.t === 'kill'); return { n, how: kill.how, head: kill.head } }
const mb = shots(3, 0.9), mh = shots(3, 1.58), pb = shots(2, 0.9); console.log('találat az öléshez: géppuska test', mb, 'fej', mh, 'pisztoly test', pb)
assert(mh.n === 1 && mh.head && mh.how === 'mg' && mb.n === 3 && pb.n === 5 && pb.how === 'pistol')
assert.equal(Math.ceil(C.droneHp / WEAPONS[3].drone), 3); assert(Math.ceil(C.droneHp / WEAPONS[2].drone) > 3)
// lőszer elfogy, utána a kés marad
put(me, 0); foe.alive = false; let fired = 0; for (let k = 0; k < 2400; k++) { cmds.set(me.id, base(3, { fire: true })); w.events.length = 0; run(1); fired += w.events.filter(e => e.t === 'shot').length } console.log('géppuska összes lőszere:', fired); assert.equal(fired, 300)
// kés: elölről 2, hátulról 1
const stab = (yaw: number) => { put(me, 0); put(foe, 1.4); cmds.set(foe.id, base(3, { yaw })); cmds.set(me.id, base(1)); run(20); let n = 0; for (let k = 0; k < 90 && foe.alive; k++) { cmds.set(me.id, base(1, { fire: true })); w.events.length = 0; run(1); n += w.events.filter(e => e.t === 'hit').length } return n }
const kn = [stab(0), stab(Math.PI)]; console.log('kés elölről / hátulról:', kn.join(' / ')); assert.deepEqual(kn, [2, 1])
// gránát: a tartás ideje adja a távolságot
const toss = (hold: number) => { put(me, 0); foe.alive = false; cmds.set(me.id, base(4, { pitch: 0.35 })); run(20); cmds.set(me.id, base(4, { ads: true, pitch: 0.35 })); run(Math.round(hold * 30)); cmds.set(me.id, base(4, { pitch: 0.35 })); run(1); const g = w.grenades[0]; assert(g); let first = 0; for (let i = 0; i < 200 && w.grenades.length; i++) { const v = g.vel.y; run(1); if (!first && v < 0 && g.vel.y > v + 1) first = Math.hypot(g.pos.x - me.pos.x, g.pos.z - me.pos.z) } return Math.round(first) }
const ds = [0.1, 0.6, 1.1, 1.7].map(toss); console.log('dobás földet érésig, m (0,1/0,6/1,1/1,7 mp tartás):', ds.join(' / ')); assert(ds.every((d, i) => !i || d > ds[i - 1]))
// túl sokáig tartva önmagát robbantja fel
put(me, 0); cmds.set(me.id, base(4)); run(20); cmds.set(me.id, base(4, { ads: true })); w.events.length = 0; run(Math.round((NADE.fuse - 0.2) * 30)); assert(me.alive); run(10); const self = w.events.find(e => e.t === 'kill'); assert(!me.alive && self?.t === 'kill' && self.killer === me && self.how === 'grenade' && me.kills < 99); console.log('kézben tartva felrobban: igen')
console.log('rendben')
