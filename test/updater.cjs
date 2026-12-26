// Az automatikus frissítés próbája helyi szerverrel. Használat: xvfb-run -a node test/updater.cjs <program>
const { _electron } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), assert = require('assert')
;(async () => {
  const cur = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8'), v = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'))).version
  const next = cur.replace('<p id="ver"></p>', '<p id="ver"></p><p id="uj">9.9.9</p>'), sha = s => crypto.createHash('sha256').update(s).digest('hex')
  let mode = 'ok', got = 0
  const srv = http.createServer((q, r) => { if (mode === 'off') return r.destroy(); if (q.url.endsWith('version.json')) r.end(JSON.stringify({ version: '9.9.9', shell: 1, sha256: mode === 'bad' ? '00' : sha(next) })); else { got++; r.end(next) } }).listen(0)
  const url = `http://127.0.0.1:${srv.address().port}/`
  const start = async home => { const a = await _electron.launch({ executablePath: process.argv[2], args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--user-data-dir=' + home], env: { ...process.env, HALALZONA_UPDATE: url, NO_PROXY: '127.0.0.1' } }), p = await a.firstWindow(); await p.waitForSelector('#go', { timeout: 30000 }); const n = await p.locator('#uj').count(); const t = await p.textContent('#ver'); await a.close(); return n ? 'új' : t }
  const A = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-')), B = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-'))
  const res = {}
  res.friss = await start(A); res.masodszor = await start(A); const once = got; mode = 'off'; res.netNelkul = await start(A); res.netNelkulElso = await start(B); mode = 'bad'; res.serult = await start(B)
  console.log(res, { letoltes: once }); srv.close()
  assert.deepEqual(res, { friss: 'új', masodszor: 'új', netNelkul: 'új', netNelkulElso: 'Verzió: ' + v, serult: 'Verzió: ' + v }); assert.equal(once, 1); console.log('rendben')
})().catch(e => { console.error(e); process.exit(1) })
