// A front és az éledési hely mozgásának szabályai.
import assert from 'node:assert'
import { World, emptyCmd, type Cmd, type Soldier } from '../src/sim.ts'
import { C, side } from '../src/config.ts'
{
  const w = new World(42), T = w.terrain, cmds = new Map<number, Cmd>(), inf = (t: number) => w.soldiers.filter(s => s.team === t && s.role === 'inf')
  for (const s of w.soldiers) { s.human = true; s.alive = false; s.respawn = 1e9 }
  const put = (s: Soldier, x: number, z: number) => { Object.assign(s, { alive: true, hp: 100, shield: 0 }); Object.assign(s.pos, { x, z, y: T.height(x, z) }) }
  const run = (sec: number) => { for (let i = 0; i < sec * 30; i++) w.step(1 / 30, cmds) }, plant = (s: Soldier, i: number, sec = 5.5) => { const f = w.flags[i]; put(s, f.pos.x + 1, f.pos.z); cmds.set(s.id, { ...emptyCmd(), use: true }); run(sec); cmds.clear(); return f.up }
  const [b1, b2] = inf(0), [r1, r2] = inf(1), red = w.flags.findIndex(f => f.home === 1), blue = w.flags.findIndex(f => f.home === 0)
  run(1); assert.equal(w.att, -1); assert(!plant(b1, red, 1) && w.front[0] < C.plant); b1.alive = false; run(30)
  put(b1, 0, 300); run(40); const f1 = w.front[0]; put(b2, 30, 300); run(40); const f2 = w.front[0]; assert(f1 > 50 && f2 > f1 + 40 && w.front[1] === -f2, `több beszivárgó jobban tolja: ${f1} ${f2}`)
  const slow = w.wait(1, 'inf'); assert(slow > C.respawnInf + 5 && w.wait(0, 'inf') === C.respawnInf && w.wait(1, 'op') > C.respawnOp, 'a visszaszorított fél lassabban éled')
  { // teljesen visszaszorítva mindenkinek respawnMax, embernek és botnak egyforma
    const keep = w.front; w.front = [C.frontMax, -C.frontMax]; for (const r of ['inf', 'op'] as const) assert.equal(w.wait(1, r), C.respawnMax)
    const t = [true, false].map(h => { put(r2, 0, 700); r2.human = h; w.hurt(r2, 999, null, 'mg', { x: 0, y: 0, z: 0 }); return r2.respawn }); assert(t[0] === t[1] && t[0] === C.respawnMax, 'egyforma idő ' + t); r2.human = true; r2.respawn = 1e9; w.front = keep
  }
  assert.equal(w.att, 0); put(r1, 0, 100); assert(!plant(r1, blue), 'a visszaszorított fél nem tűzhet zászlót'); r1.alive = false; assert(plant(b1, red), 'az előretörő igen')
  { // az előretolt fél hátországa a fronttal együtt mozog, a visszaszorítotté marad
    const base = w.base(0), op = (t: number) => w.soldiers.find(s => s.team === t && s.role === 'op')!, z = (s: Soldier) => s.pos.z * side(s.team), post = (s: Soldier) => T.posts.some(p => p.team === s.team && Math.hypot(p.x - s.pos.x, p.z - s.pos.z) < 6)
    assert(Math.abs(base - (C.zone - w.front[0])) < 1e-6 && base < C.zone - 80 && w.base(1) === C.zone)
    let least = 1e9; for (let i = 0; i < 20; i++) { w.spawn(b2); assert(z(b2) > base); least = Math.min(least, z(b2)); w.spawn(r2); assert(z(r2) > C.zone, 'hátországi éledés'); w.spawn(op(0)); assert(op(0).camp && z(op(0)) > base && !(z(op(0)) < C.zone && post(op(0)))); w.spawn(op(1)); assert(!op(1).camp && post(op(1)), 'a visszaszorított kezelő homokzsákok közt kezd') }
    assert(least < C.zone - 20, 'előretolt éledés'); console.log('hátország széle', base.toFixed(0), 'legelső éledés', least.toFixed(0))
    // a kezelő a hátország széléig mehet, visszahúzódó frontnál nem rántja vissza
    const o = op(0); put(o, 0, side(0) * (base + 1)); o.yaw = 0; cmds.set(o.id, { ...emptyCmd(), mz: 1, yaw: Math.PI }); run(1); assert(Math.abs(z(o) - base - 1) < 6 && z(o) >= base - 6, 'határ ' + z(o)); put(o, 0, side(0) * 300); run(0.5); assert(Math.abs(z(o) - 300) < 1, 'nem ugrik ' + z(o)); cmds.clear(); for (const t of [0, 1]) op(t).alive = false
  }
  assert(plant(r2, red, w.need(w.flags[red]) + 1) === false, 'a védő leveheti az ellenség zászlaját')
  { // leszedés: kiegyenlített frontnál 5 mp, visszaszorítva egyre lassabb; végjátékban már nem megy; a végén a harmadik zászlóig megy a meccs
    const f = w.flags[red], keep = w.front, up = f.up, t = w.time; f.up = true; w.front = [0, 0]; assert.equal(w.need(f), C.flagTime); w.front = [C.frontMax, -C.frontMax]; w.surge = [-999, -999]; assert.equal(w.need(f), C.flagDown); assert(w.canUse(r2, f)); w.time = C.endgame; assert(!w.canUse(r2, f), 'végjáték'); w.front = keep; f.up = up; w.time = t
    const q = new World(5); for (const s of q.soldiers) { s.human = true; s.alive = false; s.respawn = 1e9 } q.time = C.matchTime; q.step(1 / 30, new Map()); assert(q.winner === null, 'hosszabbítás'); for (const g of q.flags) if (g.home === 0) g.up = true; q.step(1 / 30, new Map()); assert.equal(q.winner, 1)
    const h = new World(6), me = h.soldiers.find(s => s.team === 0 && s.role === 'inf')!, e = h.soldiers.find(s => s.team === 1 && s.role === 'inf')!; for (const s of h.soldiers) { s.human = true; if (s !== me && s !== e) { s.alive = false; s.respawn = 1e9 } } const look = T.isFree(0, 60, 3) ? 60 : 80; Object.assign(me.pos, { x: 0, z: look, y: h.terrain.height(0, look) }); Object.assign(e.pos, { x: 0, z: look + 6, y: h.terrain.height(0, look + 6) }); e.shield = 0; for (let i = 0; i < 90; i++) h.step(1 / 30, new Map([[me.id, { ...emptyCmd(), yaw: Math.PI }]])); assert(h.time - me.seen[e.id] < 1, 'a játékos is jelzi a társainak, akit lát')
  }
  b1.alive = b2.alive = false; run(60); assert(w.att === -1 && Math.abs(w.front[0]) < 5, 'a front visszaáll'); console.log('front rendben: 1 / 2 beszivárgó', f1.toFixed(0), '/', f2.toFixed(0), 'm, újraéledés', slow.toFixed(0), 'mp')
}
{ // csapatváltás: 16-16 marad, a név és az eredmények átjönnek, a régi katonát bot viszi tovább
  const q = new World(9), a = q.join(0, 'inf'), n = (t: number) => q.soldiers.filter(s => s.team === t).length, ops = (t: number) => q.soldiers.filter(s => s.team === t && s.nextRole === 'op').length, o = [ops(0), ops(1)]; a.kills = 7
  const pos = { ...a.pos }, b = q.switchTeam(a); assert(b !== a && b.team === 1 && b.human && !a.human && b.name === 'Te' && a.name !== 'Te' && b.kills === 7 && a.kills === 0 && b.nextRole === 'inf')
  assert(a.alive && a.pos.x === pos.x && !b.alive && b.respawn === C.switchTime && n(0) === 16 && n(1) === 16 && ops(0) === o[0] && ops(1) === o[1]); for (let i = 0; i < 300; i++) q.step(1 / 30, new Map()); assert(a.speed > 0 || Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) > 1 || !a.alive, 'a bot viszi tovább'); assert(!b.alive && b.respawn < 0)
  q.spawn(b); assert(b.alive && b.pos.z > 0, 'az új oldalon éled'); q.switchRole(b, 'op'); const c = q.switchTeam(b); assert(c.team === 0 && c.nextRole === 'op' && c.human && c.respawn === C.switchTime && q.soldiers.filter(s => s.human).length === 1)
  c.respawn = 40; const e = q.switchTeam(c); assert(Math.abs(e.respawn - 25) < 1e-6, 'a szerepváltás utáni várakozás is megmarad'); const g = q.switchTeam(e); assert(Math.abs(g.respawn - 40) < 1e-6, 'oda-vissza váltással sem rövidül')
}
{ // ellentámadás: tartós visszaszorításra és ellenséges zászlóra indul, a halottak visszatérnek, a front visszalendül, meccsenként véges
  const q = new World(14), st = (t: number, f?: number) => { for (let i = 0; i < t * 30; i++) { if (f !== undefined) q.front = [f, -f]; q.step(1 / 30, new Map()) } }; for (const s of q.soldiers) { s.human = true; s.alive = false; s.respawn = 55 }
  st(C.surge.hold - 1, -500); assert(!q.surging(0) && q.held[0] > 30); for (const s of q.soldiers) s.respawn = 55; st(1.5, -500); assert(q.surging(0) && !q.surging(1) && q.surges[0] === C.surge.count - 1 && q.events.some(e => e.t === 'surge' && e.team === 0))
  assert(q.soldiers.every(s => (s.team === 0 ? s.respawn < 5 : s.respawn > 50))); assert(q.wait(0, 'inf') === C.respawnInf && q.wait(1, 'inf') === C.surge.foe); st(50); assert(q.front[0] > 200, 'visszalendül ' + q.front[0]); st(30); assert(!q.surging(0)); st(40); assert(Math.abs(q.front[0]) < 30, 'utána kiegyenlítődik')
  const f = q.flags.find(f => f.home === 1)!, s = q.soldiers.find(s => s.team === 0 && s.role === 'inf')!, use = () => { s.alive = true; s.hp = 1e9; s.useFlag = -1; s.use = 0; Object.assign(s.pos, f.pos); q.front = [100, -100]; q.att = 0; for (let i = 0; i < (C.flagTime + 0.5) * 30; i++) { q.front = [100, -100]; q.step(1 / 30, new Map([[s.id, { ...emptyCmd(), use: true }]])) } }
  use(); assert(f.up && q.surging(1) && q.surges[1] === C.surge.count - 1, 'zászlóra ellentámadás'); q.front = [600, -600]; assert.equal(q.need(f), C.flagTime, 'közben gyors a leszedés'); q.surge[1] = -999; assert.equal(q.need(f), C.flagDown)
  q.surges[1] = 0; f.up = false; s.alive = true; use(); assert(f.up && !q.surging(1), 'elfogyott')
}
console.log('rendben')
