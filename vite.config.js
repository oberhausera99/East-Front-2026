import { readFileSync } from 'node:fs'
import { viteSingleFile } from 'vite-plugin-singlefile'
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
export default { plugins: [viteSingleFile()], define: { __VERSION__: JSON.stringify(version) }, build: { target: 'es2022' } }
