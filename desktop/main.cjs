// Asztali ablak a játékhoz. Csak a lefordított dist/index.html-t tölti be, internet nem kell hozzá.
const { app, BrowserWindow, Menu } = require('electron'), path = require('path')

app.commandLine.appendSwitch('force_high_performance_gpu')
app.whenReady().then(() => {
  Menu.setApplicationMenu(null) // menü nélkül a Ctrl+W, Ctrl+R stb. nem zárja be és nem tölti újra a játékot
  const win = new BrowserWindow({ width: 1600, height: 900, minWidth: 900, minHeight: 560, title: 'Halálzóna', backgroundColor: '#26291f', show: false, webPreferences: { backgroundThrottling: false } })
  win.once('ready-to-show', () => { win.maximize(); win.show() })
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type === 'keyDown' && !i.isAutoRepeat && (i.key === 'F11' || (i.alt && i.key === 'Enter'))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault() }
  })
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.loadFile(path.join(__dirname, '../dist/index.html'))
})
app.on('window-all-closed', () => app.quit())
