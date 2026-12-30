// A rombolás szabályai: géppuska, gránát és drón hatása házra, fedezékre, fára, roncsra.
import assert from 'node:assert'
import { World, emptyCmd, yawTo, type Cmd, type Soldier } from '../src/sim.ts'
import { BREAK, WEAPONS, type Slot } from '../src/config.ts'
import { v3, type V3 } from '../src/terrain.ts'
const w = new World(42), T = w.terrain, R = () => 0.5, me = w.soldiers.find(s => s.team === 0 && s.role === 'inf')!, foe = w.soldiers.find(s => s.team === 1 && s.role === 'inf')!
for (const s of w.soldiers) { s.brain.think = () => emptyCmd(); s.alive = false; s.respawn = 1e9 }
me.human = foe.human = true
const cmds = new Map<number, Cmd>(), see = (a: V3, b: V3) => T.sight(a, b) > 0
const put = (s: Soldier, x: number, z: number) => { Object.assign(s, { alive: true, hp: 100, shield: 0, stance: 0, speed: 0, cook: 0, mag: WEAPONS.map(q => q.mag), res: WEAPONS.map(q => q.reserve), reload: 0, draw: 0, fireCd: 0, vy: 0, bloom: 0 }); Object.assign(s.pos, { x, z, y: T.height(x, z) }) }
/** Lövések száma, amíg `done` igaz nem lesz. */
const shoot = (i: Slot, at: V3, done: () => boolean) => { let n = 0; for (let k = 0; k < 3000 && !done(); k++) { const e = { x: me.pos.x, y: me.pos.y + 1.65, z: me.pos.z }; me.bloom = 0; me.mag[i] = WEAPONS[i].mag; me.weapon = i; cmds.set(me.id, { ...emptyCmd(), weapon: i, ads: true, fire: k % 2 === 0, yaw: yawTo(e, at), pitch: Math.atan2(at.y - e.y, Math.hypot(at.x - e.x, at.z - e.z)) }); w.events.length = 0; w.step(1 / 30, cmds); n += w.events.filter(e => e.t === 'shot').length } cmds.set(me.id, emptyCmd()); assert(done(), 'nem sikerült szétlőni'); return n }
// ház: a hosszanti fal ajtó melletti szakasza
const wallOf = (H: typeof T.houses[0]) => { const d = H.doors[1], k = (H.along ? H.hd : H.hw) * 0.27; return { d, x: d.x + d.nz * k, z: d.z + d.nx * k } }
const [A, B, D] = T.houses.filter(h => h.z > 0)
{ const { d, x, z } = wallOf(A), out = v3(x + d.nx * 6, A.y + 1.3, z + d.nz * 6), ins = v3(x - d.nx * 2, A.y + 1.3, z - d.nz * 2)
  assert(!see(out, ins)); put(me, out.x, out.z); const n = shoot(3, v3(x, A.y + 1.3, z), () => see(out, ins)); console.log('géppuska: lövés egy lyukig a házfalon:', n); assert(n >= 10 && n < 60)
  // drón a falon: embernyi rés, amin át lehet menni
  T.blast(v3(x + d.nx * 0.4, A.y + 1.2, z + d.nz * 0.4), BREAK.drone, R); put(me, x + d.nx * 2, z + d.nz * 2); cmds.set(me.id, { ...emptyCmd(), mz: 1, yaw: Math.atan2(d.nx, d.nz) }); for (let i = 0; i < 50; i++) w.step(1 / 30, cmds); cmds.set(me.id, emptyCmd()); assert(T.inside(me.pos, -0.3) === A, 'a résen át be lehet menni'); console.log('drón: a falon embernyi rés') }
{ // tető, födém, belső: egymás után
  const p = v3(B.x, B.y + B.h + 5, B.z), fl = v3(B.x, B.y + 1, B.z); assert(!see(p, fl)); let n = 0
  while (!see(p, fl) && n < 9) { const t = T.ray(p, v3(0, -1, 0), 20).t; T.blast(v3(p.x, p.y - t + 0.2, p.z), BREAK.drone, R); n++ } console.log('drón: a tetőn és a födémen át belát:', n, 'találat'); assert(n >= 2 && n <= 5); assert(B.parts.some(b => b.kind === 'ceiling') && B.parts.some(b => b.kind === 'roof'), 'a tető és a födém többi része a helyén marad') }
{ // összedőlés: maga alá temeti az ellenfelet, a társat nem
  put(foe, D.x, D.z); let n = 0; const op = w.soldiers.find(s => s.team === 0 && s.role === 'op')!; w.events.length = 0
  const L = D.along ? D.hd : D.hw, W = D.along ? D.hw : D.hd
  for (const l of [-0.75, 0.3, 0.8, -0.3]) for (const s of [1, -1]) if (!D.down) { const a = l * L, b = s * (W + 0.4), at = v3(D.x + (D.along ? b : a), D.y + 1.4, D.z + (D.along ? a : b)); foe.hp = 1e4; (w as any).explode(at, op, 16, 5, 'drone', false); n++ }
  const kill = w.events.find(e => e.t === 'break' && e.b.collapse); console.log('drón: a ház összedől', n, 'találattól'); assert(D.down && kill && n >= 3 && n <= 8)
  assert(!D.parts.some(b => b.kind === 'roof' || b.kind === 'ceiling')); assert(foe.hp <= 9800, 'a romok sebeznek') }
{ // fa, homokzsák, láda, roncs
  const id = T.trees.findIndex(t => t.kind === 0 && t.z > 100 && t.z < 500 && T.isFree(t.x, t.z, 9)), t = T.trees[id]; let e = { x: 0, z: 0 }
  for (let a = 0; a < 6.28; a += 0.2) { const x = t.x + Math.cos(a) * 5, z = t.z + Math.sin(a) * 5, y = T.height(x, z); if (T.ray(v3(x, y + 1.65, z), (() => { const L = Math.hypot(t.x - x, t.y + 1.5 - y - 1.65, t.z - z); return v3((t.x - x) / L, (t.y + 1.5 - y - 1.65) / L, (t.z - z) / L) })(), 9).tree === id) e = { x, z } }
  put(me, e.x, e.z); console.log('géppuska: lövés a fa kidöntéséig:', shoot(3, v3(t.x, t.y + 1.5, t.z), () => !T.treesNear(t.x, t.z).includes(id)))
  const sb = T.boxes.find(b => b.kind === 'sandbag' && b.hw > 2 && Math.abs(b.z) < 10)!, a = v3(sb.x, sb.y1 - 0.3, sb.z - 2), c = v3(sb.x, sb.y1 - 0.3, sb.z + 2); assert(!see(a, c)); T.blast(v3(sb.x, sb.y1 - 0.4, sb.z + 0.6), BREAK.grenade, R); assert(see(a, c), 'gránát rést üt a homokzsákon')
  const wr = T.boxes.find(b => b.kind === 'wreck')!, y = wr.y1; let n = 0; while (wr.hp !== 0 && n < 9) { T.blast(v3(wr.x, y + 0.3, wr.z), BREAK.drone, R); n++ } console.log('drón: a roncs szétverése:', n, 'találat'); assert(n === 3 && wr.y1 === y - 1) }
{ // kráterek: mélység, ismétlés, fedezék, védett helyek, újraéledési idő
  let c = { x: 0, z: 0 }; find: for (let z = 60; z < 560; z += 6) for (let x = -330; x < 330; x += 6) { const h = T.height(x, z); if (T.isFree(x, z, 10) && T.sample(T.marsh, x, z) < 0.05 && [-8, -4, 0, 4, 8].every(a => [-8, -4, 0, 4, 8].every(b => Math.abs(T.height(x + a, z + b) - h) < 0.5 && !T.treesNear(x + a, z + b).length))) { c = { x, z }; break find } }
  assert(c.z); const y = T.height(c.x, c.z), hit = (P: typeof BREAK.drone, x = c.x) => { const y0 = T.height(x, c.z); T.blast(v3(x, T.height(x, c.z) + 0.3, c.z), P, R); return +(y0 - T.height(x, c.z)).toFixed(2) }
  const far = T.height(c.x + 4.2, c.z), g = hit(BREAK.grenade, c.x + 7), d1 = hit(BREAK.drone); assert.equal(T.height(c.x + 4.2, c.z), far); console.log('kráter mélysége, m: gránát', g, 'drón', d1); assert(g > 0.3 && g < 0.7 && d1 > 0.9 && d1 < 1.6)
  put(me, c.x, c.z); me.stance = 2; const a = v3(c.x + 30, T.height(c.x + 30, c.z) + 1.4, c.z); let hid = 0; for (let k = 0; k < 6.28; k += 0.4) { const p = v3(c.x + Math.cos(k) * 7, y + 0.5, c.z + Math.sin(k) * 7); if (!see(p, v3(c.x, me.pos.y + 0.3, c.z))) hid++ } void a; console.log('a kráterben hasaló katona 7 m-ről, földközelből takarva:', hid, '/ 16'); assert(hid >= 12)
  for (let i = 0; i < 8; i++) hit(BREAK.drone); assert(y - T.height(c.x, c.z) < 2.6); put(me, c.x, c.z); me.stance = 0; cmds.set(me.id, { ...emptyCmd(), mz: 1, yaw: 0 }); for (let i = 0; i < 90; i++) w.step(1 / 30, cmds); cmds.set(me.id, emptyCmd()); assert(Math.hypot(me.pos.x - c.x, me.pos.z - c.z) > 4, 'a kráterből ki lehet jönni')
  const f = w.flags[0].pos, fy = T.height(f.x, f.z); T.blast(v3(f.x, fy + 0.3, f.z), BREAK.drone, R); assert(Math.abs(T.height(f.x, f.z) - fy) < 0.02, 'a zászlóhely ép'); const H = T.houses[4], hy = T.height(H.x, H.z); T.blast(v3(H.x, H.y + 0.3, H.z), BREAK.drone, R); assert.equal(T.height(H.x, H.z), hy)
  const op = w.soldiers.find(s => s.team === 1 && s.role === 'op')!; for (const s of [foe, op]) { Object.assign(s, { alive: true, hp: 1, shield: 0 }); w.hurt(s, 99, null, 'mg', s.pos) } w.front[0] = w.front[1] = 0; for (const s of [foe, op]) { s.alive = true; s.hp = 1; w.hurt(s, 99, null, 'mg', s.pos) } console.log('újraéledés: gyalogos', foe.respawn, 'mp, kezelő', op.respawn, 'mp'); assert(op.respawn >= foe.respawn * 3); w.setRole(op, 'inf'); assert(Math.abs(op.respawn - foe.respawn) < 0.01) }
console.log('rendben')
