// Local relay for OBS browser sources, phone remotes and Stream Deck/Companion. Runs on the church network; no internet needed.
// Used by server.mjs (production) and by the Vite dev server (see vite.config.ts).
import { randomBytes, randomInt } from 'node:crypto'
import { createReadStream, createWriteStream, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { networkInterfaces, tmpdir } from 'node:os'
import { streamer } from './stream.mjs'

const stream = streamer()
export const PIN = process.env.SC_PIN || String(randomInt(1000, 10000))
const clients = new Set()
const KEY = randomBytes(9).toString('base64url') // in the code a phone scans to become a camera
const offers = new Map() // phones waiting for the presenter's window to answer
let offerNo = 0
let last = null

// Pictures and videos live in the presenter's browser. When another computer needs one, that window is asked for it once and it waits here.
const files = new Map() // id → { path, type, size }
const asked = new Map() // id → those waiting for it
let folder
process.on('exit', () => { if (folder) rmSync(folder, { recursive: true, force: true }) })
const fileFor = id => files.get(id) ?? new Promise(done => {
  const give = f => { clearTimeout(late); asked.set(id, (asked.get(id) ?? []).filter(g => g !== give)); if (!asked.get(id).length) asked.delete(id); done(f) }
  const late = setTimeout(give, 120_000)
  asked.set(id, [...(asked.get(id) ?? []), give])
  if (asked.get(id).length === 1) for (const c of clients) if (c.local) c.write(`event: want\ndata: ${JSON.stringify({ id })}\n\n`)
})
async function mediaFile(req, res, id) {
  if (!/^[\w-]{1,64}$/.test(id)) return send(res, 400, { error: 'bad id' })
  if (req.method === 'POST') {
    const type = req.headers['content-type'] ?? ''
    if (!isLocal(req) || req.headers['x-smat'] !== '1' || !/^(image|video)\/[\w.+-]+$/.test(type) || !asked.has(id)) return req.resume(), send(res, 403, { error: 'not asked for' })
    folder ??= mkdtempSync(join(tmpdir(), 'smat-church-'))
    const path = join(folder, randomBytes(8).toString('hex')), out = createWriteStream(path)
    try { await pipeline(req, out) } catch { rmSync(path, { force: true }); return }
    const f = { path, type, size: out.bytesWritten }
    files.set(id, f)
    for (const [old, o] of files) { if (files.size <= 8) break; files.delete(old); rmSync(o.path, { force: true }) } // shortcut: the newest 8 stay, more when churches use more at once
    asked.get(id)?.slice().forEach(give => give(f))
    return send(res, 200)
  }
  const f = await fileFor(id)
  if (!f) return send(res, 404, { error: 'no such file' })
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), from = m ? +m[1] : 0, to = Math.min(m?.[2] ? +m[2] : f.size - 1, f.size - 1)
  if (m && from > to) { res.writeHead(416, { 'content-range': `bytes */${f.size}` }); return res.end() }
  res.writeHead(m ? 206 : 200, { 'content-type': f.type, 'content-length': to - from + 1, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", ...(m && { 'content-range': `bytes ${from}-${to}/${f.size}` }) })
  await pipeline(createReadStream(f.path, { start: from, end: to }), res).catch(() => {}) // the other computer went to another slide
}

const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body ?? {}))
}
const broadcast = (event, data) => {
  for (const c of clients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}
stream.onStatus(s => { for (const c of clients) if (c.local) c.write(`event: stream\ndata: ${JSON.stringify(s)}\n\n`) })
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

/** This computer's addresses, Wi-Fi first and the made-up networks of virtual machines last. */
export const sortNets = all => Object.entries(all).flatMap(([name, list]) => (list ?? []).filter(n => n.family === 'IPv4' && !n.internal).map(n => ({ name, ip: n.address })))
  .map(n => ({ ...n, rank: /vEthernet|WSL|VirtualBox|VMware|Hyper-V|Tailscale|ZeroTier/i.test(n.name) || n.ip.startsWith('169.254.') ? 2 : /wi-?fi|wlan|wireless/i.test(n.name) ? 0 : 1 })).sort((a, b) => a.rank - b.rank).map(({ name, ip }) => ({ name, ip }))

// The small window the phone's camera page opens for a moment: a secure page can't talk to this server, but a page of this server can, and hands the answer back.
const PHONE_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SMΛT Church</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:#000;color:#fff;font:16px system-ui"><p>Connecting…</p><script>
const q = new URLSearchParams(location.search), back = m => { opener?.postMessage(m, '*'); document.querySelector('p').textContent = m.problem ?? 'Connected. Close this page'; setTimeout(close, m.problem ? 1200 : 50) }
const join = (k, w, body) => fetch('/api/phone?k=' + encodeURIComponent(k) + '&w=' + encodeURIComponent(w), { method: 'POST', body }).then(async r => r.ok ? back(await r.json()) : back({ problem: r.status === 403 ? 'This code is old. Scan the new one' : 'Open SMΛT Church on the computer, then scan the code again' })).catch(() => back({ problem: 'The computer didn’t answer' }))
const old = location.hash.slice(1); history.replaceState(null, '', '/api/phone')
if (old) join(q.get('k'), q.get('w'), atob(old)); else { addEventListener('message', e => e.source === opener && typeof e.data?.note === 'string' && join(e.data.k, e.data.w, e.data.note), { once: true }); opener?.postMessage({ ready: 1 }, '*') }
</script>`

const COMMANDS = new Set(['next', 'prev', 'black', 'clear', 'logo', 'goto'])

const VIDEO_SITES = /^(?:[\w-]+\.)?(?:youtube\.com|facebook\.com|fb\.watch)$/
/** Opens an address on those sites, following redirects only among them. Facebook turns away a browser's name without the headers a browser sends with it. */
async function visit(link, get) {
  let u = new URL(link)
  for (let i = 0; i < 6; i++) {
    if (u.protocol !== 'https:' || u.port || !VIDEO_SITES.test(u.hostname)) return null
    const r = await get(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', accept: 'text/html', 'accept-language': 'en', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document' } })
    const to = r.headers.get('location')
    if (!to) return r.ok ? { u, r } : null
    const next = new URL(to, u)
    if (/\/(login|checkpoint)/.test(next.pathname)) return { u }
    u = next
  }
  return null
}
const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(d)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const og = (html, what) => { const m = html.match(new RegExp(`<meta property="og:${what}" content="([^"]*)"`)); return m ? decode(m[1]) : undefined }

/** The video behind a link: a short link (fb.watch, facebook.com/share) or a YouTube @name becomes the video's own address, and Facebook's also gets its title, its picture, and whether Facebook lets it play in other apps. */
export async function findLink(link, get = fetch) {
  const u = new URL(link)
  if (/youtube\.com$/.test(u.hostname) && /^\/(@|c\/|user\/)/.test(u.pathname)) u.pathname = u.pathname.split('/').slice(0, u.pathname[1] === '@' ? 2 : 3).join('/') + '/live'
  const at = await visit(u, get)
  if (!at) return null
  const html = at.r ? await at.r.text() : ''
  if (/youtube\.com$/.test(at.u.hostname)) { const id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1]; return id ? { url: `https://www.youtube.com/watch?v=${id}` } : null }
  const v = at.u.searchParams.get('v'), url = `https://www.facebook.com${at.u.pathname}${v ? `?v=${encodeURIComponent(v)}` : ''}`
  const player = await visit(`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}`, get).then(p => p?.r?.text(), () => '')
  // Facebook's title reads "3K views · 107 reactions | The title | The page".
  const title = og(html, 'title')?.split(' | ').filter(s => !/\d\S* (views|reactions)/.test(s))[0]?.normalize('NFKC').replace(/\s+/g, ' ')
  return { url, title, picture: og(html, 'image'), blocked: /Video Unavailable|may no longer exist/.test(player ?? ''), subtitles: player ? /"subtitles_src":"http/.test(player) : undefined }
}

/** Returns true if it handled the request. */
export async function api(req, res, port) {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/screen' || url.pathname === '/words') { res.writeHead(302, { location: '/?view=output&second=1' }); res.end(); return true } // short enough to type on a second computer
  if (!url.pathname.startsWith('/api/')) return false

  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
    res.write(': hi\n\n')
    if (last) res.write(`event: live\ndata: ${JSON.stringify({ ...last, now: Date.now() })}\n\n`) // now: so a device whose clock is wrong can correct for it
    clients.add(res)
    res.local = isLocal(req)
    if (res.local) for (const o of offers.values()) res.write(`event: phone\ndata: ${JSON.stringify(o.data)}\n\n`)
    if (res.local) res.write(`event: stream\ndata: ${JSON.stringify(stream.status())}\n\n`)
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
  if (url.pathname === '/api/media') return await mediaFile(req, res, url.searchParams.get('id') ?? ''), true
  if (url.pathname === '/api/link') {
    if (!isLocal(req)) return send(res, 403, { error: 'local only' }), true
    return send(res, 200, (await findLink(url.searchParams.get('url') ?? '').catch(() => null)) ?? {}), true
  }
  // A Facebook video's picture. Asked for each time because Facebook's own picture addresses stop working after some days.
  if (url.pathname === '/api/picture') {
    if (!isLocal(req)) return send(res, 403, { error: 'local only' }), true
    try {
      const at = await visit(url.searchParams.get('v') ?? '', fetch), src = new URL(og(await at.r.text(), 'image'))
      if (src.protocol !== 'https:' || !src.hostname.endsWith('.fbcdn.net')) throw new Error('not a Facebook picture')
      const r = await fetch(src, { redirect: 'error', signal: AbortSignal.timeout(8000) }), type = r.headers.get('content-type') ?? ''
      if (!r.ok || !/^image\/(jpeg|png|webp|avif)$/.test(type)) throw new Error('no picture')
      res.writeHead(200, { 'content-type': type, 'cache-control': 'private, max-age=86400' })
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch { send(res, 404, { error: 'no picture' }) }
    return true
  }
  if (url.pathname === '/api/info') {
    if (!isLocal(req)) return send(res, 403, { error: 'local only' }), true
    return send(res, 200, { pin: PIN, urls: lanUrls(port), nets: sortNets(networkInterfaces()), key: KEY, port }), true
  }

  // A phone becoming a camera: its offer waits here until the presenter's window answers it.
  if (url.pathname === '/api/phone' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' })
    return res.end(PHONE_PAGE), true
  }
  if (url.pathname === '/api/phone' && req.method === 'POST') {
    if (url.searchParams.get('k') !== KEY) return send(res, 403, { error: 'old code' }), true
    let o
    try { o = await readJson(req) } catch { return send(res, 400, { error: 'bad json' }), true }
    if (!/^[\w-]{6,40}$/.test(o?.id) || typeof o.sdp !== 'string' || o.sdp.length > 40_000 || offers.size > 9) return send(res, 400, { error: 'bad offer' }), true
    const n = ++offerNo, data = { n, w: String(url.searchParams.get('w')).slice(0, 40), id: o.id, name: String(o.name ?? 'Phone').slice(0, 30), sdp: o.sdp }
    const done = (status, body) => { clearTimeout(late); if (offers.delete(n)) send(res, status, body) }, late = setTimeout(() => done(504, { error: 'nobody answered' }), 12_000)
    offers.set(n, { data, done })
    for (const c of clients) if (c.local) c.write(`event: phone\ndata: ${JSON.stringify(data)}\n\n`)
    return true
  }
  if (url.pathname === '/api/phone/answer' && req.method === 'POST') {
    if (!isLocal(req)) return send(res, 403, { error: 'local only' }), true
    const a = await readJson(req).catch(() => ({}))
    if (typeof a.sdp === 'string') offers.get(a.n)?.done(200, { sdp: a.sdp })
    return send(res, 200), true
  }

  // Streaming to YouTube and Facebook. The header is one only our own pages can send, so a web page open in the same browser can't start or stop a stream.
  if (url.pathname.startsWith('/api/stream')) {
    if (!isLocal(req) || req.headers['x-smat'] !== '1') return send(res, 403, { error: 'local only' }), true
    const what = url.pathname.slice(11)
    if (what === '' && req.method === 'GET') return send(res, 200, stream.status()), true
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' }), true
    if (what === '/start') { const o = await readJson(req).catch(() => null), ok = !!o && stream.start(o); return send(res, ok ? 200 : 400, ok ? stream.status() : { error: 'check the stream key' }), true }
    if (what === '/add') { const o = await readJson(req).catch(() => null), ok = !!o && stream.add(o); return send(res, ok ? 200 : 400, ok ? stream.status() : { error: 'check the stream key' }), true }
    if (what === '/stop') return stream.stop(), send(res, 200, stream.status()), true
    if (what === '/data') {
      const parts = []
      let size = 0
      for await (const d of req) { size += d.length; if (size > 30_000_000) return req.destroy(), true; parts.push(d) }
      return stream.feed(url.searchParams.get('id'), Buffer.concat(parts), url.searchParams.get('level')) ? send(res, 200) : send(res, 409, { error: 'not streaming' }), true
    }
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
