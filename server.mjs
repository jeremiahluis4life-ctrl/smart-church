// Production server: serves the built app from dist/ and the local relay. Run: npm start
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { api, lanUrls, PIN } from './api.mjs'
export { PIN }

const PORT = Number(process.env.PORT) || 5174
const root = fileURLToPath(new URL('./dist/', import.meta.url))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' }

if (!existsSync(join(root, 'index.html'))) {
  console.error('No build found. Run "npm run build" first (npm start does this for you).')
  process.exit(1)
}

export const ready = new Promise(listening => createServer(async (req, res) => {
  try {
    if (await api(req, res, PORT)) return
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '')
    let file = join(root, path)
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html') // also blocks ../ escapes
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' })
    createReadStream(file).on('error', () => res.destroy()).pipe(res) // a rebuild can remove the file mid-request
  } catch (e) {
    res.writeHead(500)
    res.end('Server error')
    console.error(e)
  }
}).on('error', e => { console.error(`  Could not start on port ${PORT}: ${e.message}`); listening() }).listen(PORT, process.env.HOST || '0.0.0.0', () => {
  listening()
  console.log(`\n  SMΛT Church is running (works offline)\n`)
  console.log(`  This computer:   http://localhost:${PORT}`)
  for (const u of lanUrls(PORT)) console.log(`  Phone remote:    ${u}/?view=remote`)
  console.log(`  OBS lyrics:      http://localhost:${PORT}/?view=lower  (Browser Source)`)
  console.log(`  Remote PIN:      ${PIN}\n`)
}))
