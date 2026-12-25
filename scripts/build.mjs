import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')
const serve = process.argv.includes('--serve')

// One offline artifact. No installation, network fonts or CDN required at runtime.
async function bundle() {
  const [template, css, icon, notices, { outputFiles }] = await Promise.all([
    read('src/index.template.html'), read('src/app.css'), read('assets/logo.svg'), read('THIRD_PARTY_NOTICES.txt'),
    build({ absWorkingDir: root, entryPoints: ['src/app.js'], write: false, bundle: true,
      format: 'iife', target: 'es2022', minify: !serve, legalComments: 'none', charset: 'utf8',
      loader: { '.jpg': 'dataurl', '.md': 'text' } }),
  ])
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const fragments = {
    CSS: css, ICON: 'data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64'),
    NOTICES: escape(notices), APP: outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
  }
  return template.replace(/<!--(CSS|ICON|NOTICES|APP)-->/g, (_, key) => fragments[key])
}

if (serve) {
  const port = Number(process.env.PORT || 5173)
  createServer(async (req, res) => {
    if (!['/', '/index.html'].includes(req.url.split('?')[0])) return res.writeHead(404).end()
    try {
      const html = await bundle()
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(html)
    } catch (error) {
      console.error(error)
      res.writeHead(500).end('Build failed. Check terminal for details.')
    }
  }).listen(port, '127.0.0.1', () => console.log('md2wechat  http://127.0.0.1:' + port))
} else {
  const html = await bundle()
  await mkdir(root + 'dist/', { recursive: true })
  await writeFile(root + 'dist/index.html', html)
  console.log('dist/index.html  ' + (Buffer.byteLength(html) / 1e6).toFixed(2) + ' MB')
}
