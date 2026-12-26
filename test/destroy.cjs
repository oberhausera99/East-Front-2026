// Rombolás képekben: ház ép, drón után, belülről, összedőlve; fák, homokzsák, roncs. node test/destroy.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 900, height: 520 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(600); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  const shot = async (n, ms = 900) => { await p.waitForTimeout(ms); await p.screenshot({ path: path.join(out, n + '.png') }) }
  await p.evaluate(() => { const g = halalzona, w = g.world; w.soldiers.forEach(s => { if (s !== g.me) { s.alive = false; s.respawn = 999 } }); const op = w.soldiers.find(s => s.team === g.me.team && s !== g.me)
    g.boom = (x, y, z) => { w.events.push({ t: 'boom', pos: { x, y, z }, armed: true }); w.explode({ x, y, z }, op, 16, 5, 'drone', false) }
    g.stand = (x, z, tx, ty, tz) => { g.me.hp = 1e6; const y = w.terrain.height(x, z); Object.assign(g.me.pos, { x, z, y }); g.input.yaw = Math.atan2(x - tx, z - tz); g.input.pitch = Math.atan2(ty - y - 1.65, Math.hypot(tx - x, tz - z)) }
    g.H = w.terrain.houses.find(h => h.z < -620); g.D = g.H.doors[1] })
  await p.evaluate(() => { const g = halalzona, H = g.H, d = g.D; g.stand(d.x + d.nx * 12 + d.nz * 5, d.z + d.nz * 12 + d.nx * 5, H.x, H.y + 2, H.z) }); await shot('d1')
  await p.evaluate(() => { const g = halalzona, H = g.H, d = g.D, k = (H.along ? H.hd : H.hw) * .45; g.boom(d.x + d.nz * k + d.nx * .3, H.y + 1.3, d.z + d.nx * k + d.nz * .3); g.boom(d.x - d.nx * 1.5 - d.nz * 2, H.y + H.h + 2.6, d.z - d.nz * 1.5 - d.nx * 2) }); await shot('d2', 3800)
  await p.evaluate(() => { const g = halalzona, H = g.H, d = g.D; g.stand(d.x - d.nx * 6.5 + d.nz * 2, d.z - d.nz * 6.5 + d.nx * 2, d.x, H.y + 2.2, d.z) }); await shot('d3')
  await p.evaluate(() => { const g = halalzona, H = g.H, d = g.D; g.stand(d.x + d.nx * 12 + d.nz * 5, d.z + d.nz * 12 + d.nx * 5, H.x, H.y + 1, H.z); const L = H.along ? H.hd : H.hw, W = H.along ? H.hw : H.hd; for (const l of [-.75, .3, .8, -.3]) for (const s of [1, -1]) if (!H.down) { const a = l * L, b = s * (W + .4); g.boom(H.x + (H.along ? b : a), H.y + 1.4, H.z + (H.along ? a : b)) } }); assert(await p.evaluate(() => halalzona.H.down)); await shot('d4', 6500)
  await p.evaluate(() => { const g = halalzona, T = g.world.terrain, t = T.trees.find(t => t.kind === 0 && Math.abs(t.z) < 400 && T.treesNear(t.x, t.z).length === 1 && T.isFree(t.x, t.z, 20) && T.sample(T.forest, t.x, t.z) < .1); g.t = t; g.stand(t.x + 13, t.z - 13, t.x, t.y + 3, t.z); g.boom(t.x + 1.5, t.y + 1, t.z + 1.5) }); await shot('d5', 1500); await shot('d8', 4000)
  await p.evaluate(() => { const g = halalzona, T = g.world.terrain, s = T.boxes.find(b => b.kind === 'sandbag' && b.hw > 2 && Math.abs(b.z) < 10), r = T.boxes.find(b => b.kind === 'wreck'); g.r = r; const top = r.y1; g.stand(s.x + 1.5, s.z - 5, s.x, s.y1 - .5, s.z); g.boom(s.x, s.y1 - .3, s.z + .7); for (let i = 0; i < 3; i++) g.boom(r.x, top + .2, r.z) }); await shot('d6', 4500)
  const perf = await p.evaluate(() => { const g = halalzona; g.stand(g.r.x + 9, g.r.z + 4, g.r.x, g.r.y1, g.r.z); return g.world.terrain.boxes.length }); await shot('d7')
  assert.deepEqual(errs, []); console.log('rombolás képei rendben', perf); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
