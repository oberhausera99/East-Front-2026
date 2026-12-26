// A zászlósor szabályai: sorrend, levétel és kitűzés, frontvonal, hátország, győzelem.
import assert from 'node:assert'
import { World, emptyCmd, type Cmd, type Soldier } from '../src/sim.ts'
import { C, side } from '../src/config.ts'
for (const seed of [3, 42, 77]) {
  const w = new World(seed), T = w.terrain, cmds = new Map<number, Cmd>(), pick = (t: number, r: string) => w.soldiers.find(s => s.team === t && s.role === r)!
  assert.deepEqual(w.flags.map(f => f.owner), [0, 0, -1, 1, 1]); for (let i = 1; i < 5; i++) assert(w.flags[i].pos.z - w.flags[i - 1].pos.z > C.row - 20, 'egymás mögött')
  for (let i = 0; i < 5; i++) { const a = w.flags[i].pos, b = w.flags[4 - i].pos; assert(i === 2 || (Math.abs(a.x + b.x) < 0.01 && Math.abs(a.z + b.z) < 0.01), 'szimmetrikus'); assert(T.isFree(a.x, a.z, 3), 'szabad hely') }
  const b = pick(0, 'inf'), r = pick(1, 'inf'), op = pick(0, 'op'); for (const s of w.soldiers) { s.human = true; if (s !== b && s !== r && s !== op) { s.alive = false; s.respawn = 1e9 } }
  const run = (sec: number) => { for (let i = 0; i < sec * 30; i++) w.step(1 / 30, cmds) }, go = (s: Soldier, i: number) => { const f = w.flags[i].pos; s.alive = true; Object.assign(s.pos, { x: f.x + 1, z: f.z, y: T.height(f.x + 1, f.z) }); cmds.set(s.id, { ...emptyCmd(), use: true }) }
  go(b, 3); run(6); assert.equal(w.flags[3].owner, 1, 'nem lehet zászlót átugrani')
  go(b, 2); run(4.5); assert.equal(w.flags[2].owner, -1); run(1); assert.equal(w.flags[2].owner, 0); cmds.clear(); run(8)
  assert(w.line[0] === 0 && w.rear(0) === C.depth && w.line[1] === C.row, 'a front a zászlóhoz tolódik'); assert(w.posts(0).length >= 3 && w.posts(0).every(p => p.z * side(0) > w.rear(0) && p.z * side(0) < C.zone), 'előretolt állások')
  w.spawn(op); assert(op.pos.z * side(0) < C.zone, 'a kezelő az új hátországban éled'); w.spawn(b); assert(b.pos.z * side(0) >= C.spawnBack - 1 && b.pos.z * side(0) < C.spawnBack + 60)
  go(r, 1); run(6); assert.equal(w.flags[1].owner, 0); const oz = op.pos.z; go(r, 2); run(5.5); assert.equal(w.flags[2].owner, -1, 'levétel'); run(5.5); assert.equal(w.flags[2].owner, 1); cmds.clear(); run(8); assert(w.line[0] === C.row && w.line[1] === 0); assert(Math.abs(op.pos.z - oz) < 1, 'a kezelőt nem rángatja vissza')
  for (const i of [2, 2, 3, 3, 4, 4]) { go(b, i); r.alive = false; run(5.5); if (w.winner !== null) break }
  assert(w.winner === 0 && w.score()[0] === 5, 'mind az öt: győzelem')
}
console.log('zászlósor rendben')
