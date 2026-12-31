// Az asztali ablak ellenőrzése: Ctrl-guggolás, Ctrl+W, visszarúgás, nevek. Használat: xvfb-run -a node test/desktop.cjs <mappa> [program]
const { _electron } = require('playwright'), path = require('path'), out = process.argv[2] || '.', exe = process.argv[3]
;(async () => {
  const flags = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  const app = await _electron.launch(exe ? { executablePath: exe, args: flags } : { executablePath: require(path.resolve(__dirname, '../node_modules/electron')), args: [path.resolve(__dirname, '..'), ...flags] })
  const p = await app.firstWindow(), errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.waitForSelector('#go'); await p.waitForTimeout(1500); await p.screenshot({ path: path.join(out, 'e-menu.png') })
  await p.click('#gfx [data-v="0"]')
  await p.click('#go'); await p.waitForFunction(() => window.halalzona.me, null, { timeout: 40000 }); await p.waitForTimeout(1500)
  const kick = async () => { await p.evaluate(() => { halalzona.input.pitch = 0; halalzona.me.mag[3] = 100 }); await p.mouse.down(); await p.waitForFunction(() => halalzona.me.mag[3] <= 90, null, { timeout: 60000 }); const r = await p.evaluate(() => halalzona.input.pitch / (100 - halalzona.me.mag[3])); await p.mouse.up(); await p.waitForTimeout(300); return +r.toFixed(4) }
  const stand = await kick()
  await p.keyboard.down('Control'); await p.waitForTimeout(500); const held = await p.evaluate(() => halalzona.me.stance), crouch = await kick()
  await p.keyboard.press('w'); await p.keyboard.press('r'); await p.waitForTimeout(400) // Ctrl+W és Ctrl+R nem zárhat be semmit
  const alive = await p.evaluate(() => !!halalzona.me); await p.keyboard.up('Control'); await p.waitForTimeout(500); const released = await p.evaluate(() => halalzona.me.stance)
  // három társ és egy ellenség elénk
  await p.evaluate(() => { const g = halalzona, w = g.world, me = g.me, h = w.terrain.houses.find(b => b.z < -620); me.hp = 1e6; Object.assign(me.pos, { x: h.x + 9, z: h.z - 14 }); g.input.yaw = Math.PI; g.input.pitch = -.03
    const put = (q, x, z, st) => { q.brain.think = () => ({ mx: 0, mz: 0, up: 0, yaw: 0.4, pitch: 0, stance: st }); q.alive = true; q.hp = 1e6; q.role = 'op'; q.mode = 'foot'; if (q.team !== me.team) q.role = 'inf'; Object.assign(q.pos, { x: me.pos.x + x, z: me.pos.z + z }) }
    const f = w.soldiers.filter(q => q !== me && q.team === me.team), e = w.soldiers.find(q => q.team !== me.team && q.role === 'inf'); put(f[4], 3, 9, 0); put(f[5], -3, 12, 1); put(f[6], 7, 45, 0); put(e, 0, 7, 0); g.e = e })
  await p.waitForTimeout(1500); await p.evaluate(() => { const g = halalzona, e = g.e.pos, m = g.me.pos; g.input.yaw = Math.atan2(m.x - e.x, m.z - e.z); g.input.pitch = Math.atan2(e.y + 1.2 - m.y - 1.65, Math.hypot(e.x - m.x, e.z - m.z)) }); await p.waitForTimeout(500)
  await p.screenshot({ path: path.join(out, 'e-names.png') })
  // kis méretben is megy tovább a meccs, szünet nélkül
  const win = f => app.evaluate(({ BrowserWindow }, f) => { const w = BrowserWindow.getAllWindows()[0]; w[f](); return [w.isMinimized(), w.isFocused()] }, f), time = () => p.evaluate(() => halalzona.world.time)
  await p.evaluate(() => dispatchEvent(new Event('blur'))); console.log('kis méret', await win('minimize')); await p.waitForTimeout(700); const t0 = await time(); await p.waitForTimeout(4000); const gone = await time() - t0, paused = await p.evaluate(() => !document.querySelector('#modal').hidden); await win('restore'); console.log({ gone, paused }); if (paused || gone < 1) throw new Error('háttérben megállt')
  console.log({ locked: await p.evaluate(() => halalzona.input.locked), stand, crouch, held, released, alive, errs }); await app.close()
})().catch(e => { console.error(e); process.exit(1) })
