import { readFile, writeFile } from 'node:fs/promises'

// GitHub Pages serves the root of main. Keep the URL and resolve every file
// (including the sample image) relative to the same standalone build.
const html = await readFile('dist/index.html', 'utf8')
if (!html.includes('<head>')) throw Error('Missing build HTML head')
await writeFile('index.html', html.replace('<head>', '<head>\n    <base href="./dist/" />'))
