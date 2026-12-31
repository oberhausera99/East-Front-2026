// Ablakváltás: a meccs megy tovább, halottan megvárja a játékost, Esc-re viszont szünet. Használat: node test/away.cjs <mappa>
const { chromium } = require('playwright'), path = require('path'), assert = require('assert')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 700, height: 420 } }), errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => { try { localStorage.setItem('grafika', '0') } catch {} ; const r = window.requestAnimationFrame.bind(window); let q = null; window.requestAnimationFrame = f => (window.stopped ? ((q = f), 0) : r(f)); window.go = () => { window.stopped = false; if (q) r(q); q = null } })
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForTimeout(800); await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 40000 }); await p.waitForTimeout(2500)
  const info = () => p.evaluate(() => ({ t: halalzona.world.time, modal: !document.querySelector('#modal').hidden, alive: halalzona.me.alive, title: document.title, locked: halalzona.input.locked, away: halalzona.input.away })), start = await info(); assert(start.locked && !start.modal)
  const out = first => p.evaluate(async first => { const w = ms => new Promise(r => setTimeout(r, ms)); if (first) { document.hasFocus = () => false; dispatchEvent(new Event('blur')); await w(20); document.exitPointerLock() } else { document.hasFocus = () => false; document.exitPointerLock(); await w(20); dispatchEvent(new Event('blur')) } }, first), back = () => p.evaluate(() => { document.hasFocus = () => true; dispatchEvent(new Event('focus')) })
  for (const first of [true, false]) { // a két esemény mindkét sorrendben
    await p.evaluate(() => { const m = halalzona.me; if (m.alive) { m.shield = 0; halalzona.world.hurt(m, 1e6, null, 'mg', m.pos) } m.respawn = 3 }); await out(first); await p.waitForTimeout(700); const a = await info(); assert(!a.modal && a.away && !a.alive && / mp · /.test(a.title), JSON.stringify(a))
    await p.evaluate(() => { window.stopped = true }); await p.waitForTimeout(600); const c = await info(); await p.waitForTimeout(5000); const d = await info(); console.log('háttérben 5 mp alatt', (d.t - c.t).toFixed(1), 'mp telt el;', d.title); assert(Math.abs(d.t - c.t - 5) < 1 && !d.modal && !d.alive && /Éledhetsz/.test(d.title))
    await p.evaluate(() => go()); await back(); await p.waitForFunction(() => halalzona.me.alive, null, { timeout: 15000 }); await p.waitForTimeout(500); const e = await info(); assert(!e.modal && !e.away && e.title === 'Halálzóna'); console.log('visszatérve kurzor zárolva:', e.locked)
    if (!e.locked) { await p.waitForTimeout(1500); await p.mouse.click(300, 200); await p.waitForTimeout(500); assert((await info()).locked) }
  }
  await p.evaluate(() => document.exitPointerLock()); await p.waitForFunction(() => !document.querySelector('#modal').hidden, null, { timeout: 10000 }); assert.equal(errs.length, 0); console.log('rendben'); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
