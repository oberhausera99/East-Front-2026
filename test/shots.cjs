// Végigjátszik néhány helyzetet böngészőben, képernyőképekkel. Használat: node test/shots.cjs <kimeneti mappa>
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1180, height: 680 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errs.push(m.text()))
  const shot = n => p.screenshot({ path: path.join(out, n + '.png') })
  await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0') // videokártya nélkül csak az alacsony fokozat elég gyors
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(4000); await shot('1-menu')
  await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 }); await p.waitForTimeout(3000); await shot('2-front')
  await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(3000); await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW')
  const moved = await p.evaluate(() => halalzona.me.pos.z)
  await p.mouse.down(); await p.waitForTimeout(700); await shot('3-fire'); await p.mouse.up()
  // zászlópont mellé állítjuk a katonát, és kitűzünk egy zászlót
  await p.evaluate(() => { const g = halalzona, f = g.world.flags.find(f => f.home !== g.me.team); window.tart = setInterval(() => { g.me.hp = 1e5 }, 30); g.world.front[g.me.team] = 400; g.world.front[1 - g.me.team] = -400; Object.assign(g.me.pos, { x: f.pos.x + 1.5, y: f.pos.y, z: f.pos.z - 1.5 }); g.input.yaw = 2.4; g.input.pitch = .25 })
  await p.keyboard.down('KeyE'); await p.waitForTimeout(3000); await shot('4-flag')
  await p.waitForFunction(() => halalzona.world.flags.some(f => f.up), null, { timeout: 120000 }); await p.keyboard.up('KeyE')
  await p.keyboard.press('KeyM'); await p.waitForTimeout(500); await shot('5-map'); await p.keyboard.press('KeyM')
  // halál, majd átváltás drónkezelőre
  await p.evaluate(() => { const g = halalzona; clearInterval(window.tart); g.me.shield = 0; g.world.hurt(g.me, 1e6, g.world.soldiers.find(s => s.team !== g.me.team), 'mg', { x: 0, y: 0, z: 0 }) })
  await p.waitForTimeout(400); await p.keyboard.press('Digit2'); await p.waitForTimeout(700); await shot('6-dead')
  await p.evaluate(() => { halalzona.me.respawn = 1 }) // a kezelő 25 mp-es várakozását nem üljük végig
  await p.waitForFunction(() => halalzona.me.alive && halalzona.me.role === 'op', null, { timeout: 90000 })
  await p.evaluate(() => { halalzona.me.droneCd = 0; halalzona.me.hp = 1e5 }); await p.waitForTimeout(500); await shot('7-operator')
  await p.keyboard.down('KeyF'); await p.waitForTimeout(400); await p.keyboard.up('KeyF')
  await p.waitForFunction(() => halalzona.me.drone, null, { timeout: 60000 })
  await p.evaluate(() => { const g = halalzona, d = g.me.drone, t = g.world.soldiers.filter(s => s.team !== g.me.team && s.alive && s.role === 'inf').sort((a, b) => a.pos.z - b.pos.z)[0]; Object.assign(d.pos, { x: t.pos.x + 12, y: t.pos.y + 22, z: Math.max(-560, t.pos.z - 30) }); g.input.yaw = Math.PI + .35; g.input.pitch = -.55 })
  await p.waitForTimeout(1800); await shot('8-drone')
  await p.mouse.down(); await p.waitForTimeout(300); await p.mouse.up(); await p.waitForTimeout(500)
  const after = await p.evaluate(() => ({ mode: halalzona.me.mode, cd: halalzona.me.droneCd, fps: 0, tris: 0 }))
  await p.keyboard.press('Escape'); await p.waitForTimeout(500); await shot('9-pause')
  console.log({ moved, after, errs }); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
