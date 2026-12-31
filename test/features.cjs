// Leszállás, lövésirány a minimapen, szerepváltás. Használat: node test/features.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1000, height: 580 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); const shot = n => p.screenshot({ path: path.join(out, n + '.png') }), press = async (k, ms = 350) => { await p.keyboard.down(k); await p.waitForTimeout(ms); await p.keyboard.up(k) }
  await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0') // videokártya nélkül csak az alacsony fokozat elég gyors
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(800); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  await p.evaluate(() => { const g = halalzona, w = g.world; w.soldiers.forEach(q => { if (q !== g.me) q.brain.think = () => ({ mx: 0, mz: 0, up: 0, yaw: 0, pitch: 0, stance: 0 }) }); g.me.hp = 1e6; w.front[0] = 180
    const e = w.soldiers.filter(q => q.team === 1 && q.role === 'inf').slice(0, 2), n = g.me.pos; [[60, 50], [-170, 160]].forEach(([x, z], i) => { Object.assign(e[i].pos, { x: n.x + x, z: n.z + z }); e[i].alive = true; e[i].brain.think = () => ({ mx: 0, mz: 0, up: 0, yaw: 1.5, pitch: .3, stance: 0, fire: true }) }) })
  await p.waitForTimeout(1200); await shot('f-shots')
  await press('KeyM'); await p.waitForTimeout(300); await shot('f-map'); await press('KeyM')
  await p.evaluate(() => { const w = halalzona.world; w.held[0] = 1e3; w.front[0] = -500; w.front[1] = 500 }); await p.waitForFunction(() => halalzona.world.surging(0) && /Ellentámadásunk/.test(document.querySelector('#att').textContent), null, { timeout: 20000 }); await shot('f-surge'); await p.evaluate(() => { const w = halalzona.world; w.surge[0] = -999; w.surges[0] = 0; w.front[0] = w.front[1] = 0 })
  await press('KeyT', 60); await p.waitForTimeout(200); const ask = await p.textContent('#alert'); assert(await p.evaluate(() => halalzona.me.alive)); await press('KeyT', 60); await p.waitForTimeout(200)
  assert(await p.evaluate(() => !halalzona.me.alive)); const dead = await p.textContent('#dT')
  assert(await p.evaluate(() => halalzona.me.respawn > 15), 'kezelőként lassú az újraéledés'); await p.evaluate(() => { halalzona.me.respawn = 1 })
  await p.waitForFunction(() => halalzona.me.alive && halalzona.me.role === 'op', null, { timeout: 40000 })
  await press('KeyF', 400); await p.waitForFunction(() => halalzona.me.drone, null, { timeout: 30000 })
  await p.evaluate(() => { const g = halalzona, w = g.world, T = w.terrain, d = g.me.drone; let X, Z; for (let z = -500; z < -80; z += 7) for (let x = -300; x < 300; x += 7) if (T.isFree(x, z, 8) && T.sample(T.forest, x, z) < .1 && T.treesNear(x, z).length === 0 && T.sample(T.dirt, x, z) < .2) { X = x; Z = z } Object.assign(d.pos, { x: X, y: T.height(X, Z) + 5, z: Z }); d.vel.x = d.vel.y = d.vel.z = 0; g.input.pitch = 0; g.input.yaw = Math.PI })
  await p.keyboard.down('KeyC'); await p.waitForFunction(() => !halalzona.me.drone || halalzona.me.drone.landed, null, { timeout: 90000 }); await p.keyboard.up('KeyC'); assert(await p.evaluate(() => halalzona.me.drone?.landed), 'leszállás')
  await p.evaluate(() => { const g = halalzona, d = g.me.drone, q = g.world.soldiers.find(q => q.team === 1 && q.role === 'inf'); q.hp = 1e6; q.alive = true; q.shield = 0; Object.assign(q.pos, { x: d.pos.x + 5, z: d.pos.z + 16 }); q.brain.think = () => ({ mx: 0, mz: 1, up: 0, yaw: 1.5, pitch: 0, stance: 0 }) })
  await p.waitForTimeout(1000); await shot('f-landed'); const al = await p.textContent('#alert')
  // ellenséges drón kerete, aztán felrobbantása a levegőben
  await p.evaluate(() => { const g = halalzona, w = g.world, d = g.me.drone, o = w.soldiers.find(q => q.team === 1 && q.role === 'op'); d.landed = false; d.pos.y += 40; g.input.yaw = Math.PI; g.input.pitch = 0; d.yaw = Math.PI; o.alive = true; o.hp = 100; o.mode = 'drone'
    const f = o.drone = { ...d, id: 9999, team: 1, owner: o, pos: { x: d.pos.x + 1.5, y: d.pos.y + .5, z: d.pos.z + 6.5 }, vel: { x: 0, y: 0, z: 0 }, aw: d.aw.slice(), seen: d.seen.slice().fill(-99) }; w.drones.push(f); window.f = f; const at = { ...f.pos }, my = { ...d.pos }; window.tart = setInterval(() => { Object.assign(f.pos, at); if (d.alive) Object.assign(d.pos, my) }, 5) })
  await p.waitForTimeout(1500); await shot('f-air'); await p.mouse.down(); await p.waitForFunction(() => !window.f.alive, null, { timeout: 20000 }); await p.waitForTimeout(500); await p.mouse.up(); await shot('f-air2'); assert(await p.evaluate(() => { clearInterval(window.tart); return halalzona.me.droneKills === 1 }), 'drón a levegőben')
  await press('KeyP'); await p.waitForTimeout(300); await p.click('#mRole'); await p.waitForTimeout(600); const back = await p.evaluate(() => ({ alive: halalzona.me.alive, next: halalzona.me.nextRole }))
  // csapatváltás: halottan egy B, élve kettő, szünetből gomb
  await shot('f-dead'); await press('KeyB', 60); await p.waitForFunction(() => halalzona.me.team === 1, null, { timeout: 20000 }); await p.evaluate(() => { halalzona.me.respawn = 0 }); await p.waitForFunction(() => halalzona.me.alive && halalzona.me.pos.z > 0, null, { timeout: 40000 }); await p.waitForTimeout(1200); await shot('f-team')
  await press('KeyB', 60); assert.equal(await p.evaluate(() => halalzona.me.team), 1); await press('KeyP'); await p.waitForTimeout(300); await shot('f-pause'); await p.click('#mTeam'); await p.waitForFunction(() => halalzona.me.team === 0 && !halalzona.me.alive, null, { timeout: 20000 }); await p.waitForTimeout(800); assert.match(await p.textContent('#dT'), /Csapatváltás/)
  console.log({ ask, dead, al, back, errs }); assert.equal(errs.length, 0); assert(!back.alive && back.next === 'inf'); console.log('rendben'); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
