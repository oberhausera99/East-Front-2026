// Időjárás: gyakoriság, és hogy esőben, ködben gyengébb a szem, a drónkamera és a hőkamera.
import assert from 'node:assert'
import { World, dayAt, emptyCmd, type Front } from '../src/sim.ts'
import { C } from '../src/config.ts'
let rain = 0, fog = 0, n = 0, dry = 0
const w = new World(42)
for (const seed of [1, 2, 3, 4, 5, 6]) { const q = new World(seed); assert.deepEqual(q.sky, new World(seed).sky); if (!q.sky.length) dry++; for (let t = 0; t < C.matchTime; t += 5) { const d = dayAt(t, q.sky); n++; if (d.rain > 0.15) rain++; if (d.fog > 0.15) fog++; assert(!(d.rain && d.fog)) } }
console.log(`eső az idő ${Math.round((rain / n) * 100)}%-ában, köd ${Math.round((fog / n) * 100)}%-ában`); assert(rain && fog && !dry && (rain + fog) / n > 0.2 && (rain + fog) / n < 0.65)
// ugyanaz az álló célpont, ugyanaz a drón: hány mp alatt veszi észre
const T = w.terrain, foe = w.soldiers.find(s => s.team === 1 && s.role === 'inf')!
for (const s of w.soldiers) { s.brain.think = () => emptyCmd(); s.alive = false; s.respawn = 1e9 }
let c = { x: 0, z: 0 }; for (let z = 60; z < 560; z += 6) for (let x = -330; x < 330; x += 6) if (!c.z && T.isFree(x, z, 12) && T.sample(T.forest, x, z) < 0.05 && [-9, 0, 9].every(a => [-9, 0, 9].every(b => !T.treesNear(x + a, z + b).length))) c = { x, z }
const spot = (kind: 'rain' | 'fog' | null, thermal: boolean, d: number) => {
  w.sky = kind ? [{ from: 0, to: 1e6, kind, power: 1 }] : []; w.time = 200; Object.assign(foe, { alive: true, hp: 100, shield: 0, stance: 0, speed: 0 }); Object.assign(foe.pos, { x: c.x, z: c.z, y: T.height(c.x, c.z) }); w.step(1 / 30, new Map())
  const o = { aw: new Float32Array(w.soldiers.length), seen: new Float32Array(w.soldiers.length) }; let t = 0
  while (o.aw[foe.id] < 1 && t < 60) { (w as any).observe(o, { x: c.x + d * 0.3, y: foe.pos.y + d * 0.95, z: c.z }, 0, true, 0, 0.1, thermal); t += 0.1 } return t >= 60 ? Infinity : +t.toFixed(1) }
for (const [name, th] of [['hőkamera', true], ['nappali kamera', false]] as const) for (const d of [35, 60]) { const r = [spot(null, th, d), spot('rain', th, d), spot('fog', th, d)]; console.log(`${name}, ${d} m, észrevétel mp (derült / eső / köd):`, r.join(' / ')); assert(r[1] > r[0] && r[2] > r[0]) }
console.log('rendben')
