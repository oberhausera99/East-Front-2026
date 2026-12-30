// A front mozgásának szabályai és a vetődés.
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
  assert.equal(w.att, 0); put(r1, 0, 100); assert(!plant(r1, blue), 'a visszaszorított fél nem tűzhet zászlót'); r1.alive = false; assert(plant(b1, red), 'az előretörő igen')
  for (const s of [r2, b2]) { w.spawn(s); assert(s.pos.z * side(s.team) > C.zone, 'hátországi éledés') }
  assert(plant(r2, red) === false, 'a védő leveheti az ellenség zászlaját')
  b1.alive = b2.alive = false; run(60); assert(w.att === -1 && Math.abs(w.front[0]) < 5, 'a front visszaáll'); console.log('front rendben: 1 / 2 beszivárgó', f1.toFixed(0), '/', f2.toFixed(0), 'm, újraéledés', slow.toFixed(0), 'mp')
}
{ // vetődés: kb. 5 m, 5 mp-enként megy, csökkenti a robbanás sebzését, de a telitalálat így is halálos
  const w = new World(42), T = w.terrain, me = w.soldiers.find(s => s.team === 0 && s.role === 'inf')!, op = w.soldiers.find(s => s.team === 1 && s.role === 'op')!, cmds = new Map<number, Cmd>()
  for (const s of w.soldiers) { s.human = true; if (s !== me && s !== op) { s.alive = false; s.respawn = 1e9 } }
  let c = { x: 0, z: 0 }; find: for (let z = 60; z < 500; z += 5) for (let x = -300; x < 300; x += 5) if (T.isFree(x, z, 14) && [-10, -5, 0, 5, 10].every(a => [-10, -5, 0, 5, 10].every(b => Math.abs(T.height(x + a, z + b) - T.height(x, z)) < 0.5 && !T.treesNear(x + a, z + b).length))) { c = { x, z }; break find }
  assert(c.z); const place = () => { Object.assign(me, { alive: true, hp: 1000, shield: 0, stance: 0, diveCd: 0, dive: 0, diveSafe: -99, diveKey: false }); Object.assign(me.pos, { x: c.x, z: c.z, y: T.height(c.x, c.z) }); cmds.clear(); w.step(1 / 30, cmds) }
  const go = (n: number) => { for (let i = 0; i < n; i++) w.step(1 / 30, cmds) }
  place(); cmds.set(me.id, { ...emptyCmd(), dive: true, mx: 1 }); go(1); assert(me.dive > 0 && me.diveCd > C.dive.wait - 0.1); go(20); const far = Math.hypot(me.pos.x - c.x, me.pos.z - c.z); assert(far > 3.5 && far < 6.5, 'távolság ' + far); assert.equal(me.stance, 2)
  go(30); me.diveKey = false; go(1); assert(me.dive <= 0, 'egymás után nem megy')
  const hit = (r: number, dive: boolean) => {
    place(); op.alive = true; op.hp = 1e6; op.droneCd = 0; op.droneKey = false; if (!op.drone) { cmds.set(op.id, { ...emptyCmd(), drone: true }); go(30); cmds.clear(); go(1) }
    place(); const d = op.drone!; assert(d); if (dive) { cmds.set(me.id, { ...emptyCmd(), dive: true, mx: 1 }); go(12) } else { me.stance = 0 }
    Object.assign(d.pos, { x: me.pos.x, y: me.pos.y + 1, z: me.pos.z + r }); w.detonate(d); return Math.round(1000 - me.hp)
  }
  const st = [1, 4, 7, 10].map(r => hit(r, false)), dv = [1, 4, 7, 10].map(r => hit(r, true)); console.log('sebzés 1/4/7/10 m-ről állva:', st.join(' / '), '| elvetődve:', dv.join(' / ')); assert(st[1] >= 100 && dv[1] < 100 && dv[2] < st[2] * 0.5 && dv[0] >= 100)
}
console.log('rendben')
