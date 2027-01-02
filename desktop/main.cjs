// Asztali ablak a játékhoz. Indításkor megnézi, van-e újabb játékfájl a repó update/ mappájában,
// és ha igen, letölti (kb. 5 MB). Net nélkül a legutóbb letöltött vagy a csomagolt változat indul.
const { app, BrowserWindow, Menu, net } = require('electron'), path = require('path'), fs = require('fs'), crypto = require('crypto')

const SHELL = 1 // növeld, ha a játékfájl új képességet vár az ablaktól
const URL_BASE = process.env.HALALZONA_UPDATE || 'https://raw.githubusercontent.com/oberhausera99/East-Front-2026/main/update/'
const own = path.join(__dirname, '../dist/index.html'), dir = path.join(app.getPath('userData'), 'update')
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
const sha = b => crypto.createHash('sha256').update(b).digest('hex')

/** A legújabb helyben meglévő, sértetlen változat. */
function local() {
  const base = { version: app.getVersion(), file: own }
  try {
    const v = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')), file = path.join(dir, 'index.html')
    if (newer(v.version, base.version) && v.shell <= SHELL && sha(fs.readFileSync(file)) === v.sha256) return { version: v.version, file }
  } catch { /* még nem volt frissítés */ }
  return base
}
async function update(have) {
  const get = async (name, ms) => { const r = await net.fetch(URL_BASE + name, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(name + ' ' + r.status); return Buffer.from(await r.arrayBuffer()) }
  const v = JSON.parse(await get('version.json', 4000))
  if (!/^\d+\.\d+\.\d+$/.test(v.version) || !(v.shell <= SHELL) || !newer(v.version, have.version)) return have
  const html = await get('index.html', 30000)
  if (sha(html) !== v.sha256) throw new Error('hibás letöltés')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html); fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify(v))
  return { version: v.version, file: path.join(dir, 'index.html') }
}

app.commandLine.appendSwitch('force_high_performance_gpu')
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null) // menü nélkül a Ctrl+W, Ctrl+R stb. nem zárja be és nem tölti újra a játékot
  const win = new BrowserWindow({ width: 1600, height: 900, minWidth: 900, minHeight: 560, title: 'Halálzóna', backgroundColor: '#26291f', webPreferences: { backgroundThrottling: false } })
  win.maximize()
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type === 'keyDown' && !i.isAutoRepeat && (i.key === 'F11' || (i.alt && i.key === 'Enter'))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault() }
  })
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  let game = local()
  try { game = await update(game) } catch (e) { console.error('Frissítés kihagyva:', e.message) }
  if (!win.isDestroyed()) win.loadFile(game.file)
})
app.on('window-all-closed', () => app.quit())
