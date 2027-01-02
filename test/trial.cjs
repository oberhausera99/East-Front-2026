// Próbajelenet: gyalogos és drónos képek, kilépés, majd rendes meccs indítása.
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2] || '.', only = process.argv[3]
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || /THREE|WebGL.*(error|fail)/i.test(m.text())) errs.push(m.text().slice(0, 900)) })
  await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '1')
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(1500); const t0 = Date.now(); p.evaluate(() => setTimeout(() => document.getElementById('try').click())).catch(() => {})
  await p.waitForFunction(() => window.halalzona.trial, null, { timeout: 200000 }); console.log('betöltés', Date.now() - t0, 'ms')
  await p.evaluate(() => { const r = halalzona.renderer, f = r.render; window.most = 0; r.render = function (s, c) { f.call(this, s, c); window.most = Math.max(window.most, r.info.render.triangles); window.calls = Math.max(window.calls || 0, r.info.render.calls) } })
  // szoftveres rajzolásnál csak a képhez kellő képkockák készülnek el
  await p.evaluate(() => { const t = halalzona.trial, f = t.render; t.left = 0; t.render = function (...a) { if (this.left > 0) { f.apply(this, a); this.left-- } } })
  const shots = { // x, z, (drónnál magasság), yaw, pitch, állás
    a_mezo: [0, 60, 0, -0.12, -0.03, 0], b_ut: [25, 40, 0, -0.1, -0.06, 0], c_fuben: [-12, 30, 0, 0.3, 0.02, 1], d_haz: [3, -32, 0, -0.35, 0.05, 0], e_krater: [-14, 19, 0, -0.7, -0.35, 0], f_fasor: [27, 20, 0, -0.9, 0.12, 0],
    k_orom: [-7, -47, 0, -1.5, 0.1, 0], g_dron: [-4, 70, 9, -0.25, -0.16, 0], h_dronut: [20, 30, 15, -0.05, -0.42, 0], i_dronhaz: [-8, -15, 8, -0.45, -0.3, 0], j_magas: [-40, 90, 60, -0.5, -0.45, 0],
  }
  for (const [n, [x, z, y, yaw, pitch, st]] of Object.entries(shots)) {
    if (only && !only.split(',').includes(n[0])) continue
    await p.evaluate(([x, z, y, yaw, pitch, st]) => { const g = halalzona, t = g.trial, i = g.input; if (t.drone !== !!y) { t.toggle(); i.flying = !!y } i.yaw = yaw; i.pitch = pitch; i.stance = st; if (y) { const u = t.update; if (!t.hold) { t.hold = 1; t.update = function (dt, c) { if (this.drone) { Object.assign(this.fly.pos, this.at); this.fly.vel.x = this.fly.vel.y = this.fly.vel.z = 0 } u.call(this, dt, c) } } t.pos.x = -4; t.pos.z = 60; t.update(1e-6, i.cmd()); const o = t.fly.pos; o.x = x; o.z = z; o.y = -99; t.at = null; u.call(t, 1e-6, i.cmd()); t.at = { x, z, y: o.y + y } } else { t.pos.x = x; t.pos.z = z } }, [x, z, y, yaw, pitch, st])
    await p.evaluate(() => new Promise(r => { const t = halalzona.trial; t.left = 2; const f = () => (t.left ? requestAnimationFrame(f) : requestAnimationFrame(r)); f() })); await p.screenshot({ path: path.join(out, n + '.png'), timeout: 120000 })
  }
  const info = await p.evaluate(() => { const g = halalzona, i = g.renderer.info; return { tri: window.most, calls: window.calls, q: g.quality } })
  if (!only || only === 'x') {
    // gyalog előre, majd drónnal fel és előre, valódi billentyűkkel
    const at = () => p.evaluate(() => { const t = halalzona.trial; return { foot: { ...t.pos }, fly: { ...t.fly.pos }, drone: t.drone } }), a = await at()
    await p.keyboard.down('KeyW'); await p.waitForFunction(z => Math.abs(halalzona.trial.pos.z - z) > 1, a.foot.z, { timeout: 60000 }); await p.keyboard.up('KeyW')
    await p.keyboard.press('KeyF'); await p.waitForFunction(() => halalzona.trial.drone); const c = await at(); await p.keyboard.down('Space'); await p.keyboard.down('KeyW'); await p.waitForFunction(q => { const f = halalzona.trial.fly.pos; return f.y > q.y + 2 && f.z < q.z - 2 }, c.fly, { timeout: 60000 }); await p.keyboard.up('Space'); await p.keyboard.up('KeyW')
    await p.evaluate(() => { halalzona.setQuality(0); halalzona.trial.left = 2 }); await p.waitForFunction(() => !halalzona.trial.left, null, { timeout: 60000 })
    await p.keyboard.press('KeyF'); await p.waitForFunction(() => !halalzona.trial.drone); console.log('mozgás rendben')
    await p.evaluate(() => { const i = halalzona.input; i.onKey('KeyP') }); await p.waitForFunction(() => !halalzona.trial && !document.getElementById('menu').hidden); await p.click('#go'); await p.waitForFunction(() => halalzona.me && halalzona.me.alive, null, { timeout: 60000 })
  }
  console.log(JSON.stringify({ info, errs })); await b.close(); if (errs.length) process.exit(1)
})().catch(e => { console.error(e); process.exit(1) })
