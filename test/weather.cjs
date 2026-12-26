// Eső és köd képekben, gyalogosként, házban és hőkamerával. Használat: node test/weather.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 900, height: 520 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_/.test(m.text()) && errs.push(m.text()))
  await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0') // videokártya nélkül csak az alacsony fokozat elég gyors
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(800); await p.click('#role [data-v=op]'); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  await p.evaluate(() => { const g = halalzona, w = g.world, T = w.terrain, H = T.houses.find(h => h.z < -620), d = H.doors[1]; w.soldiers.forEach(q => { if (q !== g.me) { q.brain.think = () => ({ mx: 0, mz: 0, up: 0, yaw: 1, pitch: 0, stance: 0 }); if (q.team === g.me.team) { q.alive = false; q.respawn = 999 } } }); g.me.hp = 1e6
    g.sky = (kind, t = 200) => { w.time = t; w.sky = kind ? [{ from: 0, to: 1e6, kind, power: 1 }] : [] }
    g.at = k => { Object.assign(g.me.pos, { x: d.x + d.nx * k + d.nz * 2, z: d.z + d.nz * k + d.nx * 2, y: H.y }); g.input.yaw = k > 0 ? Math.atan2(d.nx, d.nz) + .35 : Math.atan2(-d.nx, -d.nz) - .2; g.input.pitch = .03 } })
  const snap = async (n, f, a) => { await p.evaluate(f, a); await p.waitForTimeout(900); await p.screenshot({ path: path.join(out, n + '.png') }); return p.textContent('#phase') }
  const names = [await snap('w1', () => { halalzona.at(14); halalzona.sky(null) }), await snap('w2', () => { halalzona.at(14); halalzona.sky('rain') }), await snap('w3', () => { halalzona.at(14); halalzona.sky('fog') }), await snap('w4', () => { halalzona.at(-6); halalzona.sky('rain') }), await snap('w5', () => { halalzona.at(14); halalzona.sky('rain', 640) })]
  assert.deepEqual(names, ['Dél', 'Dél, eső', 'Dél, köd', 'Dél, eső', 'Este, eső'])
  await p.evaluate(() => halalzona.sky(null)); await p.keyboard.down('KeyF'); await p.waitForTimeout(400); await p.keyboard.up('KeyF'); await p.waitForFunction(() => halalzona.me.drone, null, { timeout: 30000 })
  await p.keyboard.down('KeyE'); await p.waitForTimeout(350); await p.keyboard.up('KeyE'); await p.waitForFunction(() => halalzona.me.drone.thermal)
  for (const [n, k] of [['w6', null], ['w7', 'rain'], ['w8', 'fog']]) await snap(n, k => { const g = halalzona, w = g.world, T = w.terrain, d = g.me.drone; if (!g.c) for (let z = -500; z < -100 && !g.c; z += 10) for (let x = -300; x < 300; x += 10) if (T.isFree(x, z, 20) && T.sample(T.forest, x, z) < .1 && T.sample(T.marsh, x, z) < .1 && T.sample(T.forest, x + 20, z + 20) < .1) { g.c = { x, z }; break }
    g.sky(k); d.vel.x = d.vel.y = d.vel.z = 0; d.battery = 100; Object.assign(d.pos, { x: g.c.x, y: T.height(g.c.x, g.c.z) + 17, z: g.c.z - 34 }); g.input.yaw = Math.PI; g.input.pitch = -.35; w.soldiers.filter(q => q.team !== g.me.team && q.role === 'inf').slice(0, 5).forEach((q, i) => { q.hp = 1e6; q.alive = true; const x = g.c.x - 16 + i * 8, z = g.c.z + i % 2 * 14; Object.assign(q.pos, { x, z, y: T.height(x, z) }) }) }, k)
  assert.deepEqual(errs, []); console.log('időjárás képei rendben'); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
