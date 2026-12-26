// Bot–bot meccsek grafika nélkül: hibakeresés és egyensúly-ellenőrzés.
import { World } from '../src/sim.ts'
import { C } from '../src/config.ts'
const N = Number(process.argv[2] ?? 6), SEED = Number(process.argv[3] ?? 1000)
const sum = { knife: 0, pistol: 0, mg: 0, grenade: 0, collapse: 0, drone: 0, down: 0, placed: 0, removed: 0 } as Record<string, number>
const wins = [0, 0, 0]
let cross = 0, spawns = 0, ms = 0, worst = 0, steps = 0
for (let n = 0; n < N; n++) {
  const w = new World(SEED + n * 77), inside = new Set<number>()
  while (w.winner === null) {
    const t0 = performance.now(); w.step(1 / 30, new Map()); const t = performance.now() - t0
    ms += t; steps++; worst = Math.max(worst, t)
    for (const e of w.events) {
      if (e.t === 'kill') { sum[e.how]++; inside.delete(e.victim.id) }
      if (e.t === 'down') sum.down++
      if (e.t === 'spawn' && e.who.role === 'inf') spawns++
      if (e.t === 'flag') sum[e.up ? 'placed' : 'removed']++
    }
    w.events.length = 0
    for (const s of w.soldiers) {
      if (![s.pos.x, s.pos.y, s.pos.z, s.yaw].every(Number.isFinite)) throw new Error('NaN ' + s.id)
      if (s.role === 'op' && s.pos.z * (s.team ? 1 : -1) < C.depth - C.row) throw new Error('operátor elhagyta a zónát')
      if (s.alive && s.role === 'inf' && s.pos.z * (s.team ? 1 : -1) < w.line[s.team] - C.row * 0.8 && !inside.has(s.id)) { inside.add(s.id); cross++ }
    }
    for (const d of w.drones) if (d.pos.z * (d.team ? 1 : -1) < w.line[d.team] - C.signalLost - 60) throw new Error('drón túl messze')
  }
  wins[w.winner === -1 ? 2 : w.winner]++
  console.log(`meccs ${n}: ${(w.time / 60).toFixed(1)} perc, állás ${w.score().join('-')}, győztes ${w.winner}, fák ${w.terrain.trees.length}`)
}
console.log('győzelmek K/V/döntetlen', wins, sum)
console.log(`átkelés: ${cross}/${spawns} éledés = ${(cross / spawns * 100).toFixed(0)}%`, `lépés átlag ${(ms / steps).toFixed(2)} ms, max ${worst.toFixed(1)} ms`)
