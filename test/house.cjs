// Ház kívülről, az ajtóból és belülről. Használat: node test/house.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 900, height: 520 } }), errs = []
  p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(q => { try { localStorage.setItem('grafika', q) } catch {} }, process.env.GRAFIKA || '0'); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(800); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 30000 })
  const at = async (n, door, k, side, turn, pitch) => { await p.evaluate(([door, k, side, turn, pitch]) => { const g = halalzona, h = g.world.terrain.houses[1], d = h.doors[door]; g.me.hp = 1e6; Object.assign(g.me.pos, { x: d.x + d.nx * k + d.nz * side, z: d.z + d.nz * k + d.nx * side, y: h.y }); g.input.yaw = Math.atan2(d.nx, d.nz) + turn; g.input.pitch = pitch }, [door, k, side, turn, pitch]); await p.waitForTimeout(600); await p.screenshot({ path: path.join(out, n + '.png') }) }
  await at('h1', 1, 13, 5, .35, .05); await at('h2', 1, 2.5, 0, 0, 0); await at('h3', 1, -6.5, 2.6, Math.PI - .5, 0); await at('h4', 1, -1.5, -3, 1.2, -.1)
  console.log(errs); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
