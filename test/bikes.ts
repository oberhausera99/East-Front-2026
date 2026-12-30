// A motorkerékpár és a földutak szabályai.
import assert from 'node:assert'
import { World, emptyCmd, type Cmd, type Soldier } from '../src/sim.ts'
import { C, side } from '../src/config.ts'
import type { Bike } from '../src/bikes.ts'
import { v3 } from '../src/terrain.ts'
const w = new World(7), T = w.terrain, cmds = new Map<number, Cmd>()
for (const L of T.roads) for (const q of L) { assert(T.roadGap(q.x, q.z) < 2 && T.sample(T.marsh, q.x, q.z) < 0.3); const p = v3(q.x, T.height(q.x, q.z), q.z); T.push(p, 0.6, 1.5); assert(Math.hypot(p.x - q.x, p.z - q.z) < 0.01, 'akadály az úton') }
assert(w.bikes.list.length === C.bike.count && w.bikes.list.every(b => T.roadGap(b.pos.x, b.pos.z) < 5 && b.pos.z * side(b.home) > 100), 'motorok az utak mentén'); console.log('utak rendben, hossz:', T.roads.reduce((a, L) => a + L.length * 4, 0), 'm')
for (const s of w.soldiers) { s.human = true; s.alive = false; s.respawn = 1e9 }
const inf = (t: number) => w.soldiers.filter(s => s.team === t && s.role === 'inf'), [a, b] = inf(0), foe = inf(1)[0], op = w.soldiers.find(s => s.team === 1 && s.role === 'op')!
const put = (s: Soldier, x: number, z: number) => { Object.assign(s, { alive: true, hp: 100, shield: 0, dive: 0, diveSafe: -99, diveCd: 0, useKey: false }); Object.assign(s.pos, { x, z, y: T.height(x, z) }) }
const run = (sec: number, f?: () => void) => { for (let i = 0; i < sec * 30; i++) { w.step(1 / 30, cmds); f?.() } }, cmd = (s: Soldier, c: Partial<Cmd>) => cmds.set(s.id, { ...emptyCmd(), ...c })
const edge = T.roads[0], at = (k: Bike, i: number) => { const p = edge[i], q = edge[i + 1]; Object.assign(k, { driver: null, rider: null, speed: 0, down: false, alive: true, free: 0, steer: 0, lean: 0, yaw: Math.atan2(p.x - q.x, p.z - q.z) }); k.pos.x = p.x; k.pos.z = p.z; k.pos.y = T.height(p.x, p.z) }
const k = w.bikes.list[0]; for (const o of w.bikes.list) if (o !== k) { o.alive = false; o.back = 1e9 }
const mount = (s: Soldier) => { put(s, k.pos.x + 1.2, k.pos.z); cmd(s, { use: true }); run(0.05); cmd(s, {}); run(0.05) }
{ // felszállás ketten, végsebesség az úton, a drónnál lassabban
  at(k, 40); mount(a); mount(b); assert(k.driver === a && k.rider === b && a.bike === k); mount(foe); assert(!foe.bike, 'ellenség nem ülhet fel'); foe.alive = false
  let top = 0; const follow = () => { const n = edge.reduce((m, q, i) => (Math.hypot(q.x - k.pos.x, q.z - k.pos.z) < Math.hypot(edge[m].x - k.pos.x, edge[m].z - k.pos.z) ? i : m), 0), q = edge[Math.min(n + 4, edge.length - 1)]; let d = Math.atan2(k.pos.x - q.x, k.pos.z - q.z) - k.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cmd(a, { mz: 1, mx: Math.max(-1, Math.min(1, -d * 2.5)) }); top = Math.max(top, k.speed) }
  const z0 = k.pos.z; run(25, follow); assert(top > 17 && top <= C.bike.road * 1.06 && top < C.droneSpeed, 'végsebesség ' + top); assert(k.pos.z - z0 > 350 && !k.down && Math.hypot(b.pos.x - k.pos.x, b.pos.z - k.pos.z) < 1.2)
  console.log('végsebesség', top.toFixed(1), 'm/s; 25 mp alatt', (k.pos.z - z0).toFixed(0), 'm')
  // leugrás: a motor sofőr nélkül továbbgurul, majd eldől
  const x1 = k.pos.x, z1 = k.pos.z, hp = b.hp; cmd(a, { dive: true }); run(0.05); cmd(a, {}); assert(!a.bike && a.dive > 0 && !k.driver && k.speed > 10 && a.alive); let t = 0; while (!k.down && t < 12) { run(1 / 30); t += 1 / 30 }
  const far = Math.hypot(k.pos.x - x1, k.pos.z - z1); assert(k.down && t > 0.8 && far > 10, `gurulás ${t} ${far}`); assert(!b.bike && b.hp < hp, 'az utas leesik és megsérül'); run(2); assert.equal(k.speed, 0); console.log('sofőr nélkül', t.toFixed(1), 'mp és', far.toFixed(0), 'm után dől el; utas életereje', b.hp.toFixed(0))
}
{ // robbanás
  const boom = (d: number) => { let i = 60; while (T.sight(v3(edge[i].x + d, T.height(edge[i].x + d, edge[i].z) + 1.2, edge[i].z), v3(edge[i].x, T.height(edge[i].x, edge[i].z) + 1, edge[i].z)) < 1) i++; at(k, i); mount(a); mount(b); const from = w.soldiers.length && op; (w as unknown as { explode: (...q: unknown[]) => void }).explode(v3(k.pos.x + d, T.height(k.pos.x + d, k.pos.z) + 0.8, k.pos.z), from, C.blast, C.blastKill, 'drone', false); return { a: a.alive, b: b.alive, k: k.alive } }
  assert.deepEqual(boom(1), { a: false, b: false, k: false }); console.log('közeli drón: utasok halottak, motor kész')
  k.alive = false; k.back = 1; run(1.2); assert(k.alive, 'pótlás'); const m = boom(9); assert(m.k, '9 m-ről a motor túléli'); assert(a.hp < 70 && b.hp < 70, 'repesz'); console.log('9 m-ről az életerő', a.hp.toFixed(0), b.hp.toFixed(0))
  assert.equal(a.alive ? a.bike : null, a.alive ? k : null)
}
{ // fának ütközés
  const t = T.trees.find(t => t.r > 0.2 && T.roadGap(t.x, t.z) > 20 && Math.abs(t.z) < 500 && Math.abs(t.x) < 300 && T.sample(T.marsh, t.x, t.z) < 0.1 && T.isFree(t.x, t.z, 9))!
  at(k, 60); a.bike = b.bike = null; put(a, 0, 0); k.pos.x = t.x; k.pos.z = t.z + 2.5; k.pos.y = T.height(k.pos.x, k.pos.z); k.yaw = 0; w.bikes.board(a, k); k.speed = 12; k.ground = true; cmd(a, { mz: 1 }); run(0.5); assert(k.down && !a.bike && a.hp < 100, 'nagy ütközésnél bukás'); console.log('bukás után életerő', a.hp.toFixed(0))
}
console.log('rendben')
