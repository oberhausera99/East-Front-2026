// Motorok a böngészőben: felszállás E-vel, vezetés, tekintet, kijelző, képek. Használat: node test/bikes.cjs <képmappa>
const { chromium } = require('playwright'), out = process.argv[2] || '.', assert = require('node:assert'), path = require('node:path')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] }), p = await b.newPage({ viewport: { width: 1000, height: 640 } }), errs = []
  p.on('pageerror', e => errs.push(e.message))
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.halalzona); await p.click('#go'); await p.waitForFunction(() => halalzona.me, null, { timeout: 40000 })
  await p.evaluate(() => {
    const g = halalzona, w = g.world, me = g.me; w.day.fog && 0
    for (const s of w.soldiers) if (s !== me) { s.human = true; s.alive = false; s.respawn = 1e9 }
    const mate = w.soldiers.find(s => s.team === me.team && s !== me && s.role === 'inf'), k = w.bikes.list.find(q => q.alive), L = w.terrain.roads[0], P = L[70], Q = L[72]
    window.t = { k, mate, P, L }; k.pos.x = P.x; k.pos.z = P.z; k.pos.y = w.terrain.height(P.x, P.z); k.yaw = Math.atan2(P.x - Q.x, P.z - Q.z)
    me.hp = 1e6; me.role = 'inf'; me.mode = 'foot'; me.pos.x = P.x - 3.4; me.pos.z = P.z + 1.2; me.pos.y = w.terrain.height(me.pos.x, me.pos.z); g.input.yaw = Math.atan2(me.pos.x - P.x, me.pos.z - P.z); g.input.pitch = -0.3
  })
  await p.waitForTimeout(1500); await p.screenshot({ path: out + '/1.png' })
  await p.evaluate(() => { const { k } = t, me = halalzona.me; me.pos.x = k.pos.x - 1.8; me.pos.z = k.pos.z }); await p.waitForTimeout(900)
  assert.match(await p.textContent('#useT'), /motorra szállás/); assert(await p.isVisible('#use'))
  await p.keyboard.down('KeyE'); await p.waitForFunction(() => halalzona.me.bike, null, { timeout: 15000 }); await p.keyboard.up('KeyE')
  await p.waitForTimeout(800); await p.evaluate(() => { halalzona.input.pitch = -0.12 }); await p.keyboard.down('KeyW'); await p.waitForFunction(() => halalzona.me.bike?.speed > 8, null, { timeout: 60000 }); await p.screenshot({ path: out + '/2.png' })
  const s = await p.evaluate(() => ({ v: halalzona.me.bike.speed, d: Math.abs(halalzona.input.yaw - halalzona.me.bike.yaw), use: document.querySelector('#useT').textContent, gun: halalzona.view.gun.visible })); console.log(s)
  assert(s.d < 0.35 && !s.gun && /km\/h/.test(s.use)); await p.keyboard.up('KeyW')
  // utas nézete: a társ vezet
  await p.evaluate(() => { const w = halalzona.world, me = halalzona.me, { k, mate, L } = t, P = L[100], Q = L[102]; w.bikes.leave(me, 'dead'); mate.alive = true; mate.hp = 100; mate.pos.x = P.x; mate.pos.z = P.z; mate.pos.y = w.terrain.height(P.x, P.z); Object.assign(k, { speed: 0, down: false, free: 0, yaw: Math.atan2(P.x - Q.x, P.z - Q.z) }); k.pos.x = P.x; k.pos.z = P.z; k.pos.y = mate.pos.y; me.tumble = 0; w.bikes.board(mate, k); w.bikes.board(me, k); halalzona.input.pitch = -0.08 })
  await p.waitForTimeout(1500); await p.screenshot({ path: out + '/3.png' }); assert.match(await p.textContent('#useT'), /vezet/)
  // oldalról: ketten a motoron; majd a kiégett roncs
  await p.evaluate(() => { const w = halalzona.world, me = halalzona.me, { k, mate } = t, o = w.soldiers.find(s => s.team === me.team && s !== me && s !== mate && s.role === 'inf'); w.bikes.leave(me, 'dead'); o.alive = true; o.hp = 100; w.bikes.board(o, k); me.pos.x = k.pos.x - 3.2; me.pos.z = k.pos.z - 1.6; me.pos.y = w.terrain.height(me.pos.x, me.pos.z); halalzona.input.yaw = Math.atan2(me.pos.x - k.pos.x, me.pos.z - k.pos.z); halalzona.input.pitch = -0.2 })
  await p.waitForTimeout(1500); await p.screenshot({ path: out + '/4.png' })
  await p.evaluate(() => { const w = halalzona.world, { k } = t; w.bikes.blast({ ...k.pos }, 5); k.back = 1e9; for (const s of w.soldiers) if (s !== halalzona.me) { s.alive = false; s.respawn = 1e9 } }); await p.waitForTimeout(2500); await p.screenshot({ path: out + '/5.png' })
  // külső nézet a motoron, aztán a kocsi: volán, plató, oldalról
  await p.evaluate(() => { const w = halalzona.world, me = halalzona.me, { L } = t, k = w.bikes.list.filter(b => !b.truck)[3], P = L[110], Q = L[112]; Object.assign(k, { driver: null, rider: null, alive: true, down: false, speed: 0, free: 0, yaw: Math.atan2(P.x - Q.x, P.z - Q.z) }); k.pos.x = P.x; k.pos.z = P.z; k.pos.y = w.terrain.height(P.x, P.z); me.pos.x = P.x; me.pos.z = P.z; w.bikes.board(me, k); halalzona.input.pitch = -0.15 })
  await p.waitForTimeout(600); await p.keyboard.press('KeyV', { delay: 900 }); await p.waitForFunction(() => halalzona.view.tps, null, { timeout: 20000 }); await p.waitForTimeout(1500); await p.screenshot({ path: out + '/7.png' }); assert.match(await p.textContent('#useT'), /belső nézet/)
  await p.evaluate(() => { const w = halalzona.world, me = halalzona.me, { L } = t, c = w.bikes.list.find(b => b.truck), P = L[120], Q = L[122], o = w.soldiers.filter(s => s.team === me.team && s !== me && s.role === 'inf').slice(0, 7); t.c = c; w.bikes.leave(me, 'dead'); Object.assign(c, { driver: null, rider: null, bed: [], alive: true, down: false, speed: 0, yaw: Math.atan2(P.x - Q.x, P.z - Q.z) }); c.pos.x = P.x; c.pos.z = P.z; c.pos.y = w.terrain.height(P.x, P.z); w.bikes.board(me, c); for (const s of o) { s.alive = true; s.hp = 100; w.bikes.board(s, c) } if (c.driver !== me) { const d = c.driver; c.driver = me; if (c.rider === me) c.rider = null; c.bed = c.bed.filter(s => s !== me); if (d) c.bed.push(d) } })
  await p.waitForTimeout(2000); await p.screenshot({ path: out + '/8.png' })
  await p.keyboard.press('KeyV', { delay: 900 }); await p.waitForFunction(() => !halalzona.view.tps, null, { timeout: 20000 }); await p.waitForTimeout(1200); await p.screenshot({ path: out + '/9.png' })
  await p.evaluate(() => { const { c } = t, me = halalzona.me; c.driver = c.bed.shift(); c.bed.unshift(me); for (const s of c.bed) if (s !== me) s.human = true }); await p.waitForTimeout(1500); await p.screenshot({ path: out + '/10.png' }); assert(await p.evaluate(() => halalzona.view.gun.visible), 'platón fegyver')
  await p.evaluate(() => { const w = halalzona.world, { c } = t, me = halalzona.me; w.bikes.leave(me, 'dead'); c.rider = c.bed.shift(); me.pos.x = c.pos.x + 4.6; me.pos.z = c.pos.z + 3.4; me.pos.y = w.terrain.height(me.pos.x, me.pos.z); halalzona.input.yaw = Math.atan2(me.pos.x - c.pos.x, me.pos.z - c.pos.z); halalzona.input.pitch = -0.1; me.weapon = 1; halalzona.input.weapon = 1 }); await p.waitForTimeout(1500); await p.screenshot({ path: out + '/11.png' })
  await p.keyboard.press('KeyM'); await p.waitForTimeout(700); await p.screenshot({ path: out + '/6.png' })
  assert.deepEqual(errs, []); await b.close(); console.log('rendben')
})().catch(e => { console.error(e.message); process.exit(1) })
