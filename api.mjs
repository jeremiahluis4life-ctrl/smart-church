// Local relay for OBS browser sources, phone remotes and Stream Deck/Companion. Runs on the church network; no internet needed.
// Used by server.mjs (production) and by the Vite dev server (see vite.config.ts).
import { randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'

export const PIN = process.env.SC_PIN || String(randomInt(1000, 10000))
const clients = new Set()
let last = null

const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body ?? {}))
}
const broadcast = (event, data) => {
  for (const c of clients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}
const readJson = req =>
  new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', d => {
      raw += d
      if (raw.length > 2_000_000) req.destroy() // live state is small; refuse floods
    })
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')) } catch (e) { reject(e) }
    })
  })

export const lanUrls = port =>
  Object.values(networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => `http://${n.address}:${port}`)

const COMMANDS = new Set(['next', 'prev', 'black', 'clear', 'logo', 'goto'])

/** Returns true if it handled the request. */
export async function api(req, res, port) {
  const url = new URL(req.url, 'http://x')
  if (!url.pathname.startsWith('/api/')) return false

  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
    res.write(': hi\n\n')
    if (last) res.write(`event: live\ndata: ${JSON.stringify({ ...last, now: Date.now() })}\n\n`) // now: so a device whose clock is wrong can correct for it
    clients.add(res)
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000)
    req.on('close', () => { clients.delete(res); clearInterval(ping) })
    return true
  }

  // Only the presenter's own machine may change what's on screen or read the PIN.
  if (url.pathname === '/api/live' && req.method === 'POST') {
    if (!isLocal(req)) return send(res, 403, { error: 'local only' }), true
    let live
    try { live = await readJson(req) } catch { return send(res, 400, { error: 'bad json' }), true }
    // Two presenter windows: keep the newest change, drop the other's periodic resends.
    if ((live?.changedAt ?? 0) < (last?.changedAt ?? 0)) return send(res, 200), true
    last = live
    broadcast('live', { ...last, now: Date.now() })
    return send(res, 200), true
  }
  if (url.pathname === '/api/info') {
    if (!isLocal(req)) return send(res, 403, { error: 'local only' }), true
    return send(res, 200, { pin: PIN, urls: lanUrls(port) }), true
  }

  // Commands: POST /api/cmd {cmd} with x-pin header, or GET /api/cmd/next?pin=1234 (Stream Deck / Companion).
  const m = url.pathname.match(/^\/api\/cmd(?:\/(\w+))?$/)
  if (m) {
    const pin = req.headers['x-pin'] || url.searchParams.get('pin')
    if (!isLocal(req) && pin !== PIN) return send(res, 403, { error: 'wrong pin' }), true
    let body = {}
    if (req.method === 'POST') try { body = await readJson(req) } catch { return send(res, 400, { error: 'bad json' }), true }
    const cmd = m[1] || body.cmd
    if (!COMMANDS.has(cmd)) return send(res, 400, { error: 'unknown command' }), true
    broadcast('cmd', { cmd, itemId: typeof body.itemId === 'string' ? body.itemId : url.searchParams.get('item') || undefined })
    return send(res, 200, { ok: true }), true
  }
  return send(res, 404, { error: 'not found' }), true
}
