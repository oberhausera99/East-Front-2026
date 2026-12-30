// A motorkerékpár és a földutak szabályai.
import assert from 'node:assert'
import { World, emptyCmd, type Cmd, type Soldier } from '../src/sim.ts'
import { C, side } from '../src/config.ts'
import type { Bike } from '../src/bikes.ts'
import { v3 } from '../src/terrain.ts'
const w = new World(7), T = w.terrain, cmds = new Map<number, Cmd>()
for (const L of T.roads) for (const q of L) { assert(T.roadGap(q.x, q.z) < 2 && T.sample(T.marsh, q.x, q.z) < 0.3); const p = v3(q.x, T.height(q.x, q.z), q.z); T.push(p, 1.15, 1.5); assert(Math.hypot(p.x - q.x, p.z - q.z) < 0.01, 'akadály az úton') }
assert(w.bikes.list.length === C.bike.count + C.truck.count && [0, 1].every(h => w.bikes.list.filter(b => b.truck && b.home === h).length === 1) && w.bikes.list.every(b => T.roadGap(b.pos.x, b.pos.z) < 6 && b.pos.z * side(b.home) > 100), 'motorok az utak mentén'); console.log('utak rendben, hossz:', T.roads.reduce((a, L) => a + L.length * 4, 0), 'm')
for (const s of w.soldiers) { s.human = true; s.alive = false; s.respawn = 1e9 }
const inf = (t: number) => w.soldiers.filter(s => s.team === t && s.role === 'inf'), [a, b] = inf(0), foe = inf(1)[0], op = w.soldiers.find(s => s.team === 1 && s.role === 'op')!
const put = (s: Soldier, x: number, z: number) => { Object.assign(s, { alive: true, hp: 100, shield: 0, tumble: 0, useKey: false, ground: true, vy: 0 }); Object.assign(s.pos, { x, z, y: T.height(x, z) }) }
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
  const x1 = k.pos.x, z1 = k.pos.z, hp = b.hp; cmd(a, { use: true }); run(0.05); cmd(a, {}); assert(!a.bike && a.tumble > 0 && !k.driver && k.speed > 10 && a.alive); let t = 0; while (!k.down && t < 12) { run(1 / 30); t += 1 / 30 }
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
{ // platós kocsi
  const c = w.bikes.list.find(b => b.truck)!, men = inf(0), P = edge[90], Q = edge[91]; for (const s of w.soldiers) { if (s.bike) w.bikes.leave(s, 'dead'); s.alive = false; s.respawn = 1e9 } k.alive = false; k.back = 1e9
  const reset = (i = 90) => { for (const s of w.soldiers) if (s.bike) w.bikes.leave(s, 'dead'); const P = edge[i], Q = edge[i + 1]; Object.assign(c, { driver: null, rider: null, bed: [], speed: 0, down: false, alive: true, back: 0, free: 0, steer: 0, idle: 0, yaw: Math.atan2(P.x - Q.x, P.z - Q.z) }); Object.assign(c.pos, { x: P.x, z: P.z, y: T.height(P.x, P.z) }) }
  const from = (s: Soldier, x: number, f: number) => { const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw); put(s, c.pos.x + x * cs - f * sn, c.pos.z - x * sn - f * cs); cmd(s, { use: true }); run(0.05); cmd(s, {}); run(0.05) }
  const load = () => { from(men[0], -1.8, 0); from(men[1], 1.8, 0); for (const s of men.slice(2, 10)) from(s, 0, -3.3) }
  reset(); load(); assert(c.driver === men[0] && c.rider === men[1] && c.bed.length === 8, `ülések ${c.driver?.id} ${c.rider?.id} ${c.bed.length}`)
  put(foe, 0, 0); foe.pos.x = c.pos.x + 2; foe.pos.z = c.pos.z; cmd(foe, { use: true }); run(0.05); cmd(foe, {}); assert(!foe.bike, 'ellenség nem szállhat be'); foe.alive = false
  const m = men[4].mag[3], n = men[1].mag[3], o = men[0].mag[3]; for (const s of [men[4], men[1], men[0]]) cmd(s, { fire: true, yaw: 1, weapon: 3 }); run(1); assert(men[4].mag[3] < m && men[1].mag[3] === n && men[0].mag[3] === o, 'csak a platóról lehet lőni'); for (const s of men) cmd(s, {})
  let top = 0; const drive = () => { const near = edge.reduce((m, q, i) => (Math.hypot(q.x - c.pos.x, q.z - c.pos.z) < Math.hypot(edge[m].x - c.pos.x, edge[m].z - c.pos.z) ? i : m), 0), q = edge[Math.min(near + 4, edge.length - 1)]; let d = Math.atan2(c.pos.x - q.x, c.pos.z - q.z) - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cmd(men[0], { mz: 1, mx: Math.max(-1, Math.min(1, -d * 2.5)) }); top = Math.max(top, c.speed) }
  run(12, drive); assert(top > C.sprint * 2 && top < C.bike.road && top < C.droneSpeed, 'végsebesség ' + top); assert(c.bed.every(s => Math.hypot(s.pos.x - c.pos.x, s.pos.z - c.pos.z) < 2.9 && s.pos.y > c.pos.y + 0.5))
  // a vezető kiugrik: gurul tovább kormányozhatatlanul, de nem borul fel; a többiek rajta maradnak vagy ütközéskor leesnek
  const x = c.pos.x, z = c.pos.z; cmd(men[0], { use: true }); run(0.05); cmd(men[0], {}); assert(!men[0].bike && men[0].tumble > 0 && !c.driver && c.speed > 8); cmd(men[1], { mz: 1, mx: 1 }); let t = 0; while (Math.abs(c.speed) > 0.01 && t < 40) { run(1 / 30); t += 1 / 30 } const far = Math.hypot(c.pos.x - x, c.pos.z - z); assert(c.alive && !c.down && t < 30 && far > 5); console.log('kocsi', top.toFixed(1), 'm/s; vezető nélkül', t.toFixed(1), 'mp,', far.toFixed(0), 'm')
  // közeli drón: a kocsi megsemmisül, a platón ülők meghalnak
  reset(100); load(); (w as unknown as { explode: (...q: unknown[]) => void }).explode(v3(c.pos.x, c.pos.y + 1.6, c.pos.z), op, C.blast, C.blastKill, 'drone', false); assert(!c.alive && men.slice(0, 10).filter(s => s.alive).length <= 2, 'túlélők ' + men.filter(s => s.alive).length); console.log('telitalálat után élők:', men.slice(0, 10).filter(s => s.alive).length)
  // a drón a karosszériának ütközve robban; gyalog nem lehet átmenni rajta
  reset(110); assert(w.bikes.struck(v3(c.pos.x, c.pos.y + 1, c.pos.z)) && !w.bikes.struck(v3(c.pos.x, c.pos.y + 4, c.pos.z))); const g = men[0]; put(g, c.pos.x, c.pos.z); run(0.05); const d = w.bikes.gap(c, g.pos); assert(d > 0.3, 'benne áll ' + d)
}
{ // az álló járművek a fronttal tolódnak, de a játékos közeléből nem tűnnek el
  const q = new World(11), v = q.bikes.list; for (const s of q.soldiers) { s.human = true; s.alive = false; s.respawn = 1e9 }
  const go = (f: number) => { for (let i = 0; i < 400; i++) { q.front = [f, -f]; q.step(1 / 30, new Map()) } }, avg = (h: number) => { const l = v.filter(b => b.home === h); return l.reduce((a, b) => a + b.pos.z * side(h as 0 | 1), 0) / l.length }
  const ok = (f: number) => v.every(b => { const [lo, hi] = q.bikes.band(b), z = b.pos.z * side(b.home); return z > lo - 51 && z < hi + 51 && z > (b.home ? f : -f) - 25 && q.terrain.roadGap(b.pos.x, b.pos.z) < 6 })
  go(0); const a = [avg(0), avg(1)]; go(400); const c = [avg(0), avg(1)]; console.log('járművek átlagos helye, kék/piros:', a.map(Math.round), '→ kék nyomul:', c.map(Math.round)); assert(ok(400) && c[0] < a[0] - 150)
  go(-C.frontMax); assert(ok(-C.frontMax) && avg(0) > avg(1) + 200, 'visszafelé is')
  const b = v.find(b => b.home === 1)!, me = q.soldiers[0], z = b.pos.z; me.alive = true; me.hp = 1e9; Object.assign(me.pos, { x: b.pos.x + 60, z: b.pos.z }); go(C.frontMax); assert.equal(b.pos.z, z, 'a játékos mellől nem tűnik el'); me.alive = false; go(C.frontMax); assert(b.pos.z !== z)
}
{ // drónkezelő járművön: beszállhat, utasként drónt indít, a hátországból nem viheti ki
  const q = new World(12), T = q.terrain, c = q.bikes.list.find(b => b.truck)!, [o, p] = q.soldiers.filter(s => s.team === 0 && s.role === 'op'), i = q.soldiers.find(s => s.team === 0 && s.role === 'inf')!, m = new Map<number, Cmd>()
  for (const s of q.soldiers) { s.human = true; s.alive = false; s.respawn = 1e9 } for (const s of [o, p, i]) { s.alive = true; s.hp = 1e9; s.mode = 'foot' }
  const E = T.roads.find(L => L.some(a => a.z < -C.zone - 30) && L.some(a => a.z > -C.zone + 100) && L.length > 40)!, set = () => { const k = E.findIndex((a, n) => n > 0 && n < E.length - 1 && Math.abs(a.z + C.zone + 25) < 5), A = E[k]; Object.assign(c, { driver: null, rider: null, bed: [], speed: 0, alive: true, down: false, yaw: Math.PI }); Object.assign(c.pos, { x: A.x, z: A.z, y: T.height(A.x, A.z) }) }
  const go = (t: number) => { for (let n = 0; n < t * 30; n++) { q.front = [0, 0]; q.step(1 / 30, m) } }, line = -C.zone
  set(); Object.assign(o.pos, { x: c.pos.x + 1.8, y: c.pos.y, z: c.pos.z }); assert(q.bikes.near(o) === c, 'a kezelő is beszállhat'); q.bikes.board(o, c); c.rider = null; c.bed = []; c.driver = o; q.bikes.board(i, c)
  m.set(o.id, { ...emptyCmd(), mz: 1, drone: true }); go(8); assert(o.bike === c && o.mode === 'foot' && i.bike === c && Math.abs(c.speed) < 0.5 && c.pos.z < line + 1 && c.pos.z > line - 14, `a határon megáll ${c.pos.z}`)
  m.set(o.id, { ...emptyCmd(), mz: -1 }); const at = c.pos.z; go(4); assert(c.pos.z < at - 5, `visszafelé mehet ${at} ${c.pos.z}`)
  for (const s of [o, i]) q.bikes.leave(s, 'dead'); set(); c.driver = i; i.bike = c; c.bed = [p]; p.bike = c
  m.clear(); m.set(p.id, { ...emptyCmd(), drone: true }); go(0.1); m.set(p.id, { ...emptyCmd(), up: 1 }); m.set(i.id, { ...emptyCmd(), mz: 1 }); go(C.goggles + 0.5); assert(p.mode === 'drone' && p.drone, 'platóról indított drón')
  go(6); assert(!p.bike && p.mode === 'drone' && p.drone && i.bike === c && c.pos.z > line + 5 && p.pos.z < line + 3 && p.alive, `a határon leszáll ${[!p.bike, p.mode, !!p.drone, i.bike === c, c.pos.z, c.speed, p.pos.z, p.hp]}`)
}
console.log('rendben')
