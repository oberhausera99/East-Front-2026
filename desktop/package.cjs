// Csomagolás: node desktop/package.cjs [win32|linux|darwin] [x64|arm64] -> release/
const { packager } = require('@electron/packager'), fs = require('fs'), path = require('path'), os = require('os')
;(async () => {
  const root = path.join(__dirname, '..'), stage = fs.mkdtempSync(path.join(os.tmpdir(), 'halalzona-'))
  // csak a futáshoz szükséges fájlok kerülnek a csomagba
  fs.cpSync(path.join(root, 'dist'), path.join(stage, 'dist'), { recursive: true })
  fs.mkdirSync(path.join(stage, 'desktop')); fs.copyFileSync(path.join(__dirname, 'main.cjs'), path.join(stage, 'desktop/main.cjs'))
  const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json')))
  fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name: 'halalzona', productName: 'Halalzona', version: v.version, main: 'desktop/main.cjs' }))
  const electronVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'))).version
  console.log(await packager({ dir: stage, out: path.join(root, 'release'), name: 'Halalzona', platform: process.argv[2] || 'win32', arch: process.argv[3] || 'x64', electronVersion, overwrite: true, asar: true, prune: false }))
  const loc = path.join(root, 'release', `Halalzona-${process.argv[2] || 'win32'}-${process.argv[3] || 'x64'}`, 'locales')
  if (fs.existsSync(loc)) for (const f of fs.readdirSync(loc)) if (!['hu.pak', 'en-US.pak'].includes(f)) fs.rmSync(path.join(loc, f))
  fs.rmSync(stage, { recursive: true })
})().catch(e => { console.error(e); process.exit(1) })
