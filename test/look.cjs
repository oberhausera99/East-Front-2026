// Beállított helyekről készít képeket a megjelenítés ellenőrzéséhez. Használat: node test/look.cjs <mappa> [fokozat 0-2] [nézetek vesszővel]
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2] || '.', q = process.argv[3] || '2', only = (process.argv[4] || '').split(',').filter(Boolean)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /error|warn/.test(m.type()) && !/ERR_|Failed to load|GPU stall/.test(m.text()) && errs.push(m.text().slice(0, 900)))
  await p.addInitScript(q => { let s = 4; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; try { localStorage.setItem('grafika', q) } catch {} }, q)
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.halalzona, null, { timeout: 60000 })
  const t0 = Date.now(); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 60000 }); console.log('indulás', Date.now() - t0, 'ms')
  await p.evaluate(() => { window.requestAnimationFrame = () => 0 }); await p.waitForTimeout(800)
  const views = { front: [0], forest: [0], house: [0], inside: [0], village: [0], dusk: [3], night: [4], rain: [1, 1, 0], fog: [0, 0, 1], thermal: [4], drone: [1], soldiers: [1], pistol: [1], knife: [1], nade: [1], boom: [2], marsh: [1], face: [1] }
  if (process.env.JS) await p.evaluate(process.env.JS)
  for (const [n, [phase, rain, fog]] of Object.entries(views)) {
    if (only.length && !only.includes(n)) continue
    const t = await p.evaluate(({ n, phase, rain, fog }) => {
      const g = halalzona, w = g.world, me = g.me, T = w.terrain, v = g.view; me.alive = true; me.mode = 'foot'; me.stance = 0; me.weapon = { pistol: 2, knife: 1, nade: 4 }[n] || 3
      w.time = 150 * phase + 60; w.sky = []; w.step(0.001, new Map()); w.day.rain = rain || 0; w.day.fog = fog || 0
      const put = (x, z, yaw, pitch, up = 0) => { me.pos.x = x; me.pos.z = z; me.pos.y = T.height(x, z) + up; me.yaw = yaw; me.pitch = pitch; g.input.yaw = yaw; g.input.pitch = pitch }
      const at = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z)), h = T.houses[2]
      const best = (f, zl = 700) => { let m = -1e9, r = { x: 0, z: 0 }; for (let z = -zl; z < zl; z += 11) for (let x = -380; x < 380; x += 11) { const q = f(x, z); if (q > m) { m = q; r = { x, z } } } return r }
      if (n === 'forest') { const q = best((x, z) => T.sample(T.forest, x, z) - Math.abs(T.sample(T.forest, x + 22, z) - .4) * .8); put(q.x + 14, q.z, 1.57, 0.06) }
      else if (n === 'marsh') { const q = best((x, z) => T.sample(T.marsh, x, z) - Math.abs(T.height(x, z) - .35)); put(q.x, q.z, 1, -0.12) }
      else if (n === 'inside') put(h.x - 1, h.z - 1, 2.2, 0)
      else if (n === 'village' || n === 'boom') { const q = T.houses[5]; put(q.x + 26, q.z + 22, at({ x: q.x + 26, z: q.z + 22 }, q), 0.02) }
      else if (n === 'drone') put(h.x + 40, h.z + 30, at({ x: h.x + 40, z: h.z + 30 }, h), -0.5, 34)
      else if (n === 'front') put(20, 480, 0, -0.03)
      else put(h.x + 11, h.z + 9.5, at({ x: h.x + 11, z: h.z + 9.5 }, h), 0.03)
      if (n === 'soldiers' || n === 'face') { const c = n === 'face' ? 1.7 : 4; w.soldiers.filter(s => s !== me).forEach((s, i) => { if (i % 5 && n === 'face') return; const k = (i % 6) - 2.5; s.alive = true; s.stance = i % 6 === 4 ? 1 : 0; s.weapon = [3, 3, 2, 1, 3, 4][i % 6]; s.pos.x = me.pos.x - Math.sin(me.yaw) * (c + (i / 6 | 0) * 3) + Math.cos(me.yaw) * k * 1.1; s.pos.z = me.pos.z - Math.cos(me.yaw) * (c + (i / 6 | 0) * 3) - Math.sin(me.yaw) * k * 1.1; s.pos.y = T.height(s.pos.x, s.pos.z); s.yaw = me.yaw + Math.PI + (i % 3 - 1) * .7 }) }
      const old = w.events.length; w.events.length = 0
      if (n === 'boom') { const q = T.houses[5]; w.events.push({ t: 'boom', pos: { x: q.x + 9, y: T.height(q.x + 9, q.z + 9) + .3, z: q.z + 9 }, armed: true }); for (const e of w.events) v.event(e, me) }
      v.thermal = n === 'thermal'
      const t1 = performance.now(); for (let i = 0; i < 90; i++) v.update(n === 'boom' ? .003 : .02, me, false, 0)
      const t2 = performance.now(); g.renderer.info.autoReset = false; g.renderer.info.reset(); g.post.render(g.renderer, v.scene, v.cam, v.thermal); const i = g.renderer.info.render; return { upd: +((t2 - t1) / 90).toFixed(2), calls: i.calls, tris: i.triangles }
    }, { n, phase, rain, fog })
    if (n === 'face' || n === 'soldiers') await p.evaluate(() => { halalzona.view.gun.visible = false })
    const url = await p.evaluate(() => { const g = halalzona, v = g.view; g.post.render(g.renderer, v.scene, v.cam, v.thermal); return document.getElementById('gl').toDataURL('image/jpeg', .9) })
    require('fs').writeFileSync(path.join(out, `${n}-${q}.jpg`), Buffer.from(url.split(',')[1], 'base64')); console.log(n, JSON.stringify(t))
  }
  console.log({ errs: [...new Set(errs)] }); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
