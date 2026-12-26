// Közeli képek: célpont drónból, ellenséges drón és katonák gyalogosként, falu.
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1000, height: 600 } }), errs = []
  p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0') // videokártya nélkül csak az alacsony fokozat elég gyors
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(1500); await p.click('#team .red'); await p.click('#role [data-v=op]'); await p.click('#go')
  await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  await p.keyboard.down('KeyF'); await p.waitForTimeout(400); await p.keyboard.up('KeyF'); await p.waitForFunction(() => halalzona.me.drone, null, { timeout: 40000 })
  await p.evaluate(() => { const g = halalzona, d = g.me.drone, t = g.world.soldiers.find(s => s.team !== g.me.team && s.role === 'inf'); g.t = t; t.shield = 0; t.hp = 1e6; Object.assign(d.pos, { x: t.pos.x + 3, y: t.pos.y + 11, z: t.pos.z + 20 }); d.vel.y = 0; g.input.yaw = .1; g.input.pitch = -.45 })
  await p.evaluate(() => { halalzona.t.brain.think = () => ({ mx: 0, mz: 0, up: 0, yaw: 0, pitch: 0, stance: 0 }) })
  await p.waitForFunction(() => { const g = halalzona; return !g.me.drone || g.world.time - g.me.drone.seen[g.t.id] < .3 }, null, { timeout: 40000 }); await p.screenshot({ path: path.join(out, 'a-target.png') })
  await p.keyboard.down('KeyF'); await p.waitForTimeout(400); await p.keyboard.up('KeyF'); await p.waitForTimeout(400)
  const back = await p.evaluate(() => halalzona.me.mode)
  // a saját hátországban, társakkal szemben
  await p.evaluate(() => { const g = halalzona, w = g.world, s = w.soldiers.filter(q => q !== g.me).slice(0, 5); g.me.hp = 1e6; const o = w.terrain.houses.find(b => b.z > 640); Object.assign(g.me.pos, { x: o.x + 9, z: o.z + 16 }); s.forEach((q, i) => { q.brain.think = () => ({ mx: 0, mz: i == 3 ? .5 : 0, up: 0, yaw: g.me.yaw + 2.6, pitch: 0, stance: i % 3 }); q.alive = true; q.hp = 1e6; q.role = 'op'; Object.assign(q.pos, { x: o.x + 5 + i * 1.7, z: o.z + 9 }) }); g.input.stance = 0; g.input.yaw = .1; g.input.pitch = -.05 })
  await p.waitForTimeout(1300); await p.screenshot({ path: path.join(out, 'b-squad.png') })
  await p.mouse.down({ button: 'right' }); await p.waitForTimeout(1200); await p.screenshot({ path: path.join(out, 'c-ads.png') })
  console.log({ back, errs }); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
