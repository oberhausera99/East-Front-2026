// Képek a négy tárgyról, a dobás ívéről, a találati naplóról és a táblázatról; valódi billentyűkkel. node test/items.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1000, height: 580 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0'); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(600); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  const shot = n => p.screenshot({ path: path.join(out, n + '.png') })
  await p.evaluate(() => { const g = halalzona; g.me.hp = 1e6; g.input.pitch = 0.05; const f = g.world.soldiers.filter(s => s.team !== g.me.team), o = g.world.soldiers.filter(s => s.team === g.me.team && s !== g.me)
    f.forEach(s => { s.alive = false; s.respawn = 999 })
    const kill = (k, v, how, head = false) => g.world.events.push({ t: 'kill', killer: k, victim: v, how, head }); setTimeout(() => { kill(o[0], f[0], 'mg', true); kill(f[1], o[1], 'drone'); kill(g.me, f[2], 'knife'); kill(o[2], f[3], 'grenade'); kill(f[4], o[3], 'pistol') }, 5500) })
  for (const [k, n] of [['Digit1', 1], ['Digit2', 2], ['Digit3', 3], ['Digit4', 4]]) { await p.keyboard.press(k, { delay: 60 }); await p.waitForFunction(n => halalzona.me.weapon === n && halalzona.me.draw <= 0, n, { timeout: 40000 }); await p.waitForTimeout(300); await shot('i' + n) }
  await p.mouse.move(500, 290); await p.mouse.down({ button: 'right' }); await p.waitForFunction(() => halalzona.me.cook > 1.2, null, { timeout: 40000 }); await shot('i5'); await p.mouse.up({ button: 'right' })
  await p.waitForFunction(() => halalzona.me.mag[4] === 2 && !halalzona.me.cook, null, { timeout: 40000 })
  await p.evaluate(() => { const g = halalzona, f = g.world.soldiers.filter(s => s.team !== g.me.team); f.slice(0, 5).forEach((s, i) => { s.alive = false; s.respawn = 40 + i * 9 }); f.slice(5).forEach(s => { s.alive = true }) })
  await p.keyboard.down('Tab'); await p.waitForFunction(() => document.querySelectorAll('#mB tr.dead').length >= 5, null, { timeout: 40000 })
  const left = () => p.evaluate(() => Math.max(...[...document.querySelectorAll('#mB tr.dead td:last-child')].map(q => parseInt(q.textContent)))), t0 = await left(); assert(t0 > 60 && t0 < 80, 'visszaszámlálás ' + t0)
  await p.waitForFunction(t => Math.max(...[...document.querySelectorAll('#mB tr.dead td:last-child')].map(q => parseInt(q.textContent))) < t, t0, { timeout: 40000 }); await shot('i6'); await p.keyboard.up('Tab')
  assert.deepEqual(errs, []); console.log('tárgyak rendben'); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
