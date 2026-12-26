// Az update/ mappába teszi a lefordított játékot; a main ágra feltöltve az asztali programok ezt töltik le.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), root = path.join(__dirname, '..')
const html = fs.readFileSync(path.join(root, 'dist/index.html')), { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json')))
fs.mkdirSync(path.join(root, 'update'), { recursive: true })
fs.writeFileSync(path.join(root, 'update/index.html'), html)
fs.writeFileSync(path.join(root, 'update/version.json'), JSON.stringify({ version, shell: 1, sha256: crypto.createHash('sha256').update(html).digest('hex') }) + '\n')
console.log('frissítés kész:', version)
