// Napszakok és hőkép képernyőképei. Használat: node test/daylight.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 900, height: 520 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_/.test(m.text()) && errs.push(m.text()))
  await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0') // videokártya nélkül csak az alacsony fokozat elég gyors
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(800); await p.click('#role [data-v=op]'); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  await p.evaluate(() => { const g = halalzona, w = g.world; w.soldiers.forEach(q => { if (q !== g.me) q.brain.think = () => ({ mx: 0, mz: 0, up: 0, yaw: 1, pitch: 0, stance: q.id % 3 }) }); g.me.hp = 1e6; g.input.pitch = .02 })
  await p.evaluate(() => { halalzona.world.sky = [] }) // az időjárást a weather.cjs nézi
  for (let i = 0; i < 5; i++) { await p.evaluate(i => { halalzona.world.time = 150 * i + 40 }, i); await p.waitForTimeout(700); await p.screenshot({ path: path.join(out, `day${i}.png`) }) }
  await p.evaluate(() => { halalzona.world.time = 200 }); await p.keyboard.down('KeyF'); await p.waitForTimeout(400); await p.keyboard.up('KeyF'); await p.waitForFunction(() => halalzona.me.drone, null, { timeout: 30000 })
  // öt ellenség szétszórva a drón előtt, füves terepen
  await p.evaluate(() => { const g = halalzona, w = g.world, T = w.terrain, d = g.me.drone; let X = 0, Z = -300; for (let z = -500; z < -100; z += 10) for (let x = -300; x < 300; x += 10) if (T.sample(T.forest, x, z) < .1 && T.sample(T.forest, x + 20, z + 20) < .2 && T.sample(T.marsh, x, z) < .1 && T.sample(T.dirt, x, z) < .1) { X = x; Z = z }
    g.p = () => { w.drones.filter(q => q !== d).forEach(q => { q.alive = false }); d.vel.x = d.vel.y = d.vel.z = 0; d.battery = 100; Object.assign(d.pos, { x: X, y: T.height(X, Z) + 16, z: Z - 32 }); g.input.yaw = Math.PI; g.input.pitch = -.4; w.soldiers.filter(q => q.team === 1 && q.role === 'inf').slice(0, 5).forEach((q, i) => { q.hp = 1e6; q.alive = true; Object.assign(q.pos, { x: X - 16 + i * 8, z: Z + i % 2 * 9 }) }) }; g.p() })
  const e = async () => { await p.keyboard.down('KeyE'); await p.waitForTimeout(350); await p.keyboard.up('KeyE'); await p.waitForTimeout(500) }
  const snap = async n => { await p.evaluate(() => halalzona.p()); await p.waitForTimeout(450); await p.screenshot({ path: path.join(out, n + '.png') }) }
  await snap('cam-day'); await e(); await snap('hot-day'); const on = await p.evaluate(() => halalzona.me.drone?.thermal)
  await p.evaluate(() => { halalzona.world.time = 640 }); await snap('hot-night'); await e(); await snap('cam-night')
  const filter = await p.evaluate(() => document.getElementById('gl').style.filter); console.log({ on, filter, errs }); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
