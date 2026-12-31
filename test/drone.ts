// A drón szabályai: repesz, fedezék, több találat, lezuhanáskor robbanás.
import assert from 'node:assert'
import { World, emptyCmd, dirOf, yawTo, type Cmd, type Soldier } from '../src/sim.ts'
import { C } from '../src/config.ts'
const w = new World(42), op = w.soldiers.find(s => s.team === 1 && s.role === 'op')!, me = w.soldiers.find(s => s.team === 0 && s.role === 'inf')!
for (const s of w.soldiers) { s.brain.think = () => emptyCmd(); if (s !== me && s !== op) { s.alive = false; s.respawn = 1e9 } }
const cmds = new Map<number, Cmd>(); op.human = me.human = true
const run = (n: number) => { for (let i = 0; i < n; i++) w.step(1 / 30, cmds) }
const launch = () => { op.droneCd = 0; op.droneKey = false; cmds.set(op.id, { ...emptyCmd(), drone: true }); run(45); cmds.set(op.id, emptyCmd()); run(1); assert(op.drone); return op.drone! }
const T = w.terrain
// sík, nyílt hely a halálzónában
let spot = { x: 0, z: 0 }
find: for (let z = 60; z < 500; z += 5) for (let x = -300; x < 300; x += 5) {
  let ok = T.isFree(x, z, 15) && T.isFree(x + 12, z, 6); const h = T.height(x, z)
  for (let a = 0; a < 16 && ok; a++) for (const r of [4, 9, 14]) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (Math.abs(T.height(X, Z) - h) > 0.6 || T.treesNear(X, Z).length) ok = false }
  if (ok) { spot = { x, z }; break find }
}
assert(spot.z, 'nincs sík hely')
const place = (s: Soldier) => { Object.assign(s, { alive: true, hp: 100, shield: 0, stance: 0, hurtAt: w.time }); Object.assign(s.pos, { x: spot.x, z: spot.z, y: T.height(spot.x, spot.z) }) }
const blast = (r: number, stance: 0 | 2 = 0) => { const d = launch(); place(me); me.stance = stance; Object.assign(d.pos, { x: spot.x + r, z: spot.z, y: T.height(spot.x + r, spot.z) + 1 }); w.detonate(d); return 100 - me.hp }
const open = [3, 5, 8, 11, 14, 18].map(r => Math.round(blast(r))); console.log('sebzés nyílt terepen 3/5/8/11/14/18 m:', open.join(' / '), '| hasalva 8 m:', Math.round(blast(8, 2)))
assert(open[1] >= 100 && open[2] > 80 && open[4] > 10 && open[5] === 0)
T.boxes.push({ x: spot.x + 1.5, z: spot.z, y0: -5, y1: T.height(spot.x, spot.z) + 2.5, hw: 0.3, hd: 3, kind: 'wall' })
const cov = [5, 8].map(r => blast(r)); console.log('fal mögött 5/8 m:', cov.join(' / ')); assert(cov.every(v => v === 0)); T.boxes.pop()
// lelövés: több találat, majd zuhanás és robbanás
const d = launch(); place(me); Object.assign(d.pos, { x: spot.x + 3, z: spot.z, y: me.pos.y + 25 }); d.vel.x = d.vel.y = d.vel.z = 0
let hits = 0, boom = false, down = false; w.events.length = 0
for (let i = 0; i < 900 && !boom; i++) {
  const e = { x: me.pos.x, y: me.pos.y + 1.65, z: me.pos.z }
  cmds.set(me.id, { ...emptyCmd(), fire: !down, ads: true, yaw: yawTo(e, d.pos), pitch: Math.atan2(d.pos.y - e.y, Math.hypot(d.pos.x - e.x, d.pos.z - e.z)) }); me.mag[3] = 100
  run(1); for (const q of w.events) { if (q.t === 'hit' && !q.victim) hits++; if (q.t === 'down') { down = true; assert(d.alive && d.falling && !op.drone) } if (q.t === 'boom') boom = q.armed } w.events.length = 0
}
console.log({ hits, down, boom, 'a lezuhanó drón sebzése': Math.round(100 - me.hp) })
assert(hits === 3 && down && boom && me.hp < 100 && d.pos.y - T.height(d.pos.x, d.pos.z) < 1.5); void dirOf; void C
// hőkamera: fűben hasaló, mozdulatlan katona; nappal gyorsan meglátja, este sokkal lassabban
const spot10 = (t: number, hot: boolean) => { w.time = t; const q = launch(); place(me); me.stance = 2; me.speed = 0; cmds.set(me.id, { ...emptyCmd(), stance: 2 }); me.firedAt = -99; Object.assign(q.pos, { x: spot.x, z: spot.z + 5, y: me.pos.y + 45 }); q.vel.x = q.vel.y = q.vel.z = 0
  if (hot) { cmds.set(op.id, { ...emptyCmd(), use: true }); run(3); assert(q.thermal) } cmds.set(op.id, { ...emptyCmd(), use: hot }); q.aw.fill(0); let n = 0; while (q.aw[me.id] < 1 && n < 900) { run(1); n++ } if (q.alive) w.detonate(q); return +(n / 30).toFixed(1) }
const t = { 'dél kamera': spot10(160, false), 'dél hőkép': spot10(160, true), 'este kamera': spot10(610, false), 'este hőkép': spot10(610, true) }
console.log('észlelésig eltelt mp (30 = nem látta meg):', t); assert(t['dél hőkép'] < t['dél kamera'] && t['este hőkép'] > t['dél hőkép'] * 3)
{ op.droneCd = 0; const q = launch(); assert(Math.hypot(q.pos.x - op.pos.x, q.pos.z - op.pos.z) < 12, 'a kezelőtől indul: ' + q.pos.z); w.detonate(q); assert.equal(op.droneCd, 0, 'azonnal építhető új drón') }
op.droneCd = 0; const z = launch(); w.detonate(z); let wait = 0; while (op.droneCd > 0) { run(1); wait++ } // óvatos leszállás a talaj közeléből és magasról is, pihenés, mozgásjelzés, felszállás; gyors becsapódás viszont robban
for (const [h, vy] of [[3, 0], [25, -10]]) {
  const q = launch(); me.alive = false; Object.assign(q.pos, { x: spot.x, z: spot.z, y: T.height(spot.x, spot.z) + h }); q.vel.x = q.vel.z = 0; q.vel.y = vy
  cmds.set(op.id, { ...emptyCmd(), up: -1 }); let n = 0; while (!q.landed && q.alive && n++ < 600) run(1)
  assert(q.landed && q.alive, `leszállás ${h} m-ről`); const bat = q.battery; cmds.set(op.id, emptyCmd()); run(300); assert(q.alive && q.battery === bat && w.time - q.motion > 5)
  place(me); me.pos.x += 14; cmds.set(me.id, { ...emptyCmd(), mz: 1, yaw: 0 }); run(30); assert(w.time - q.motion < 0.5, 'mozgásjelzés'); cmds.set(me.id, emptyCmd())
  cmds.set(op.id, { ...emptyCmd(), up: 1 }); run(20); assert(q.alive && !q.landed && q.pos.y > T.height(q.pos.x, q.pos.z) + 1, 'felszállás'); cmds.set(op.id, emptyCmd()); w.detonate(q)
}
{ const q = launch(); Object.assign(q.pos, { x: spot.x, z: spot.z, y: T.height(spot.x, spot.z) + 25 }); cmds.set(op.id, { ...emptyCmd(), mz: 1, pitch: -1.4 }); run(90); assert(!q.alive, 'gyors becsapódás'); cmds.set(op.id, emptyCmd()) }
console.log('leszállás, pihenés, mozgásjelzés, felszállás rendben')
// szerepváltás élve és az előretolt újraéledés
{ place(me); w.switchRole(me, 'op'); assert(!me.alive); w.spawn(me); assert(me.role === 'op' && Math.abs(me.pos.z) > C.zone); w.switchRole(me, 'inf'); w.spawn(me); assert(me.role === 'inf' && me.pos.z < -C.zone, 'hátországi éledés ' + me.pos.z); console.log('szerepváltás, hátországi éledés rendben') }
// a hátországban is öl; kezelő átváltásakor a drón azonnal zuhan; ház: ajtó átjárható, fal nem, a tető véd
{ op.alive = true; op.hp = 100; me.hp = 100; me.alive = true; const h = T.houses.find(q => q.z > C.zone)!, dr = h.doors[1], put = (k: number, side = 0) => { place(me); Object.assign(me.pos, { x: dr.x + dr.nx * k + dr.nz * side, z: dr.z + dr.nz * k + dr.nx * side, y: h.y }) }
  const walk = (side: number) => { put(3, side); cmds.set(me.id, { ...emptyCmd(), mz: 1, yaw: Math.atan2(dr.nx, dr.nz) }); run(50); cmds.set(me.id, emptyCmd()); return !!T.inside(me.pos, -0.3) }
  assert(walk(0), 'ajtón be'); assert(!walk(1.6), 'falon át nem')
  const at = (x: number, y: number, z: number) => { const q = launch(); q.pos.x = x; q.pos.y = y; q.pos.z = z; w.detonate(q); return 100 - me.hp }
  put(-2); assert.equal(at(h.x, h.y + h.h + 6, h.z), 0, 'a tető véd'); put(4); assert(at(me.pos.x + 1, me.pos.y + 2, me.pos.z) >= 100, 'hátországi találat')
  const q = launch(); q.pos.y += 40; q.vel.x = 27; const x0 = q.pos.x; op.droneKey = false; cmds.set(op.id, { ...emptyCmd(), drone: true }); run(1); assert(q.falling && op.mode === 'foot' && !op.drone); let n = 1; while (q.alive && n < 200) { run(1); n++ }
  console.log(`ház és hátország rendben; magára hagyott drón 45 m-ről ${(n / 30).toFixed(1)} mp alatt, ${Math.abs(q.pos.x - x0).toFixed(0)} m sodródással csapódik be`); assert(n < 75); cmds.set(op.id, emptyCmd()) }
console.log('új drón', (wait / 30).toFixed(1), 'mp múlva'); assert(wait === 0)
{ // drón drón ellen: robbantással és ütközéssel is a levegőben semmisül meg; távolabbról és saját drónnal nem
  const foe = w.soldiers.find(q => q.team !== op.team && q.role === 'op')!, mate = w.soldiers.find(q => q.team === op.team && q !== op && q.role === 'op')!
  const two = (o: Soldier, gap: number, v: number) => { me.alive = false; for (const s of [op, o]) { s.alive = true; s.hp = 100; s.human = true; s.droneCd = 0 } cmds.set(o.id, { ...emptyCmd(), drone: !o.drone }); o.droneKey = false; const a = launch(); run(20); const b = o.drone!; assert(b); cmds.set(o.id, emptyCmd()); const y = T.height(spot.x, spot.z) + 40
    Object.assign(a.pos, { x: spot.x, y, z: spot.z }); Object.assign(b.pos, { x: spot.x + gap, y, z: spot.z }); Object.assign(a.vel, { x: v, y: 0, z: 0 }); Object.assign(b.vel, { x: -v, y: 0, z: 0 }); w.events.length = 0; return [a, b] }
  let [a, b] = two(foe, 7, 0); const k = op.droneKills; cmds.set(op.id, { ...emptyCmd(), fire: true }); run(1); assert(!a.alive && !b.alive && op.droneKills === k + 1 && !foe.drone && foe.mode === 'foot'); assert(w.events.some(e => e.t === 'down' && e.how === 'blast')); cmds.set(op.id, emptyCmd())
  ;[a, b] = two(foe, 12, 0); w.detonate(a); assert(b.alive && !b.falling, 'távol'); w.detonate(b)
  ;[a, b] = two(foe, 3, 28); run(4); assert(!a.alive && !b.alive, 'szemből ütközve'); [a, b] = two(mate, 3, 0); w.detonate(a); assert(b.alive && !b.falling, 'saját'); w.detonate(b)
}
console.log('rendben')
