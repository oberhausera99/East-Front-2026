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
  assert(plant(r2, red) === false, 'a védő leveheti az ellenség zászlaját')
  b1.alive = b2.alive = false; run(60); assert(w.att === -1 && Math.abs(w.front[0]) < 5, 'a front visszaáll'); console.log('front rendben: 1 / 2 beszivárgó', f1.toFixed(0), '/', f2.toFixed(0), 'm, újraéledés', slow.toFixed(0), 'mp')
}
console.log('rendben')
