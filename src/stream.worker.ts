/** Turns the live screen and its sound into H.264 and AAC and hands them to the local server. In a worker because a page's own timers slow down when another window covers it. */
type Job = { id: string; video: ReadableStream<VideoFrame>; audio: ReadableStream<AudioData>; width: number; height: number; fps: number; bitrate: number; /** false: tried before going live, and it gave nothing */ chip: boolean; /** the website: where the helper is, and which sites */ relay?: { line: string; sites: Record<string, string> } }

const parts: Uint8Array[] = []
let level = 0
const put = (kind: number, us: number, data: Uint8Array) => {
  const b = new Uint8Array(9 + data.length), v = new DataView(b.buffer)
  v.setUint8(0, kind); v.setUint32(1, Math.max(0, Math.round(us / 1000))); v.setUint32(5, data.length); b.set(data, 9)
  parts.push(b)
}
const bytes = (c: EncodedVideoChunk | EncodedAudioChunk) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); return b }
const join = (list: Uint8Array[]) => {
  const out = new Uint8Array(list.reduce((n, k) => n + k.length, 0))
  list.reduce((at, k) => (out.set(k, at), at + k.length), 0)
  return out
}
/** Leaves out the notes some encoders add for services that send several sizes at once (H.264 part 14); not every site expects them. */
const plain = (b: Uint8Array) => {
  const v = new DataView(b.buffer), keep: Uint8Array[] = []
  for (let i = 0; i + 4 < b.length;) { const n = 4 + v.getUint32(i); if ((b[i + 4] & 31) !== 14) keep.push(b.subarray(i, i + n)); i += n }
  return join(keep)
}
const setup = (d?: AllowSharedBufferSource) => d && (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer)).slice()
const fail = (e: unknown) => postMessage({ problem: e instanceof Error ? e.message : String(e) })

type Size = Pick<Job, 'width' | 'height' | 'fps' | 'bitrate'>
const h264 = ({ width, height, fps, bitrate }: Size, chip: boolean): VideoEncoderConfig => ({ codec: 'avc1.4d0028', width, height, bitrate, framerate: fps, bitrateMode: 'constant', latencyMode: 'realtime', hardwareAcceleration: chip ? 'no-preference' : 'prefer-software', avc: { format: 'avc' } })

/** Whether the video chip gives anything back. Tried before going live: found out during the stream, viewers get seconds of black. */
const chipWorks = (size: Size) => new Promise<boolean>(done => {
  const e = new VideoEncoder({ output: () => end(true), error: () => end(false) }), canvas = new OffscreenCanvas(size.width, size.height), g = canvas.getContext('2d')!
  let n = 0
  const feed = setInterval(() => {
    if (n > 60) return end(false) // 2 s and nothing
    g.fillStyle = `hsl(${n * 40} 60% 50%)`; g.fillRect(0, 0, size.width, size.height)
    if (e.encodeQueueSize < 5) { const f = new VideoFrame(canvas, { timestamp: n * 1e6 / size.fps }); e.encode(f, { keyFrame: !n }); f.close() }
    n++
  }, 1000 / size.fps)
  const end = (ok: boolean) => { clearInterval(feed); if (e.state !== 'closed') e.close(); done(ok) }
  e.configure(h264(size, true))
})

onmessage = async ({ data }: MessageEvent<Job | { test: Size }>) => 'test' in data ? postMessage({ chip: await chipWorks(data.test).catch(() => false) }) : run(data)

async function run({ id, video, audio, width, height, fps, bitrate, chip, relay }: Job) {
  const start = performance.now(), now = () => (performance.now() - start) * 1000
  const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d', { alpha: false, willReadFrequently: true })! // in normal memory: pictures drawn on the graphics card can get stuck on their way to the encoder

  // The computer's video chip does this with little work, but some take the pictures and never give any back, or break off. Then the slower way, which always works.
  let pictures: VideoEncoder, heard = 0
  const encoder = () => {
    const mine: VideoEncoder = new VideoEncoder({ error: e => { if (mine !== pictures) return; if (chip) slower(); else fail(e) }, output: (c, m) => {
      if (mine !== pictures) return
      heard = performance.now()
      const d = setup(m?.decoderConfig?.description)
      if (d) put(0, c.timestamp, d)
      put(c.type === 'key' ? 1 : 2, c.timestamp, plain(bytes(c)))
    } })
    mine.configure(h264({ width, height, fps, bitrate }, chip))
    heard = performance.now()
    return mine
  }
  const slower = () => { chip = false; whole = -1; const old = pictures; pictures = encoder(); if (old.state !== 'closed') old.close(); console.info('video chip gave nothing: using the processor') }
  let shown = -1, whole = -1
  pictures = encoder()
  const sound = new AudioEncoder({ error: fail, output: (c, m) => {
    if (m?.decoderConfig) put(3, c.timestamp, setup(m.decoderConfig.description) ?? new Uint8Array([0x11, 0x90])) // AAC-LC, 48 kHz, stereo
    put(4, c.timestamp, bytes(c))
  } })
  sound.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 })

  // The screen only sends a picture when something moves; the sites want a steady number, so the newest one is drawn again.
  let newest: VideoFrame | undefined, seen = false
  void (async () => {
    const r = video.getReader()
    for (let f = await r.read(); !f.done; f = await r.read()) {
      const v = f.value
      seen = true
      newest?.close()
      newest = undefined
      if (Math.abs(v.displayWidth / v.displayHeight - width / height) < 0.01) { newest = v; continue } // already the right shape: straight to the encoder, which is much less work
      const k = Math.min(width / v.displayWidth, height / v.displayHeight), w = v.displayWidth * k, h = v.displayHeight * k
      if (w < width - 2 || h < height - 2) { g.fillStyle = '#000'; g.fillRect(0, 0, width, height) }
      g.drawImage(v, (width - w) / 2, (height - h) / 2, w, h)
      v.close()
    }
    postMessage({ problem: 'closed' })
  })().catch(fail)

  const draw = setInterval(() => {
    if (!seen && now() < 3e6) { heard = performance.now(); return } // nothing filmed yet: no black pictures first
    const n = Math.floor(now() * fps / 1e6)
    if (performance.now() - heard > 2500) { if (chip) slower(); else if (performance.now() - heard > 6000) { clearInterval(draw); return fail('this computer could not make the video') } }
    if (n <= shown || pictures.encodeQueueSize > 4 || pictures.state !== 'configured') return // a computer that can't keep up shows fewer pictures, on time
    shown = n
    const f = new VideoFrame(newest ?? canvas, { timestamp: Math.round(n * 1e6 / fps) }), key = Math.floor(n / fps / 2)
    pictures.encode(f, { keyFrame: key !== whole })
    whole = key
    f.close()
  }, 1000 / fps / 3)

  void (async () => {
    const r = audio.getReader()
    let next = -1
    for (let f = await r.read(); !f.done; f = await r.read()) {
      const a = f.value, us = a.numberOfFrames / a.sampleRate * 1e6, due = now() - us
      if (next < 0 || Math.abs(due - next) > 120_000) next = Math.max(0, due) // sound cards keep slightly different time: step back onto ours
      const data = new Float32Array(a.numberOfFrames * 2)
      for (const ch of [0, 1]) a.copyTo(data.subarray(ch * a.numberOfFrames, (ch + 1) * a.numberOfFrames), { planeIndex: Math.min(ch, a.numberOfChannels - 1), format: 'f32-planar' })
      for (let i = 0; i < data.length; i += 8) level = Math.max(level, Math.abs(data[i]))
      const same = new AudioData({ format: 'f32-planar', sampleRate: a.sampleRate, numberOfFrames: a.numberOfFrames, numberOfChannels: 2, timestamp: Math.round(next), data })
      next += us
      a.close()
      if (sound.state === 'configured') sound.encode(same)
      same.close()
    }
  })().catch(fail)

  if (relay) { await overRelay(relay, id, { width, height, fps, bitrate }); clearInterval(draw); return postMessage({ over: true }) }
  // Handed over in order, one parcel at a time.
  let misses = 0
  for (;;) {
    await new Promise(r => setTimeout(r, 120))
    if (!parts.length) continue
    const sent = parts.splice(0), loud = level
    level = 0
    const r = await fetch(`/api/stream/data?id=${id}&level=${loud.toFixed(4)}`, { method: 'POST', headers: { 'x-smat': '1' }, body: join(sent) }).catch(() => null)
    if (r?.ok) { misses = 0; continue }
    if (r?.status === 409 || ++misses > 20) break
  }
  clearInterval(draw)
  postMessage({ over: true })
}

/** The website's way: one line to the helper online. It is opened again whenever the internet drops, and the helper keeps the sites waiting meanwhile. */
function overRelay({ line, sites }: { line: string; sites: Record<string, string> }, id: string, format: { width: number; height: number; fps: number; bitrate: number }) {
  return new Promise<void>(done => {
    const windows = new BroadcastChannel('smat-stream')
    let going: number[] = [] // when each parcel left that has not arrived yet. The browser's own count leaves out what the computer itself holds back.
    let ws: WebSocket, open = false, tries = 0, over = false, skipping = false, dropped = false, loud = 0, heard = Date.now(), air: Record<string, any> = { on: true, id, since: Date.now(), level: 0, sites: Object.fromEntries(Object.keys(sites).map(n => [n, { state: 'connecting', why: '', slow: false }])) }
    const setups = new Map<number, Uint8Array>() // said only once by the encoders, and needed again after a new start
    const tell = () => { windows.postMessage({ ...air, level: loud }); loud = 0; dropped = false }
    const end = () => { if (over) return; over = true; clearInterval(beat); clearInterval(send); ws.close(); windows.postMessage({ ...air, on: false }); windows.close(); done() }
    const connect = () => {
      open = false
      const mine = ws = new WebSocket(line)
      mine.onopen = () => { tries = 0; going = []; open = true; heard = Date.now(); skipping = true; ws.send(JSON.stringify({ do: 'start', id, sites, format })); if (setups.size) { ws.send(join([...setups.values()])); going.push(heard) } }
      mine.onmessage = ({ data }) => {
        heard = Date.now()
        const s = JSON.parse(data)
        if (s === 1) return void going.shift()
        if (s.error) { postMessage({ problem: s.error }); return end() }
        air = { ...s, since: air.since }
        if (!s.on) end()
      }
      mine.onclose = () => { if (mine !== ws || over) return; open = false; air = { ...air, sites: Object.fromEntries(Object.entries<any>(air.sites).map(([n, x]) => [n, x.state === 'refused' || x.state === 'ended' ? x : { ...x, state: 'reconnecting', why: 'offline' }])) }; setTimeout(() => { if (!over) connect() }, Math.min(2000, 500 * 2 ** tries++)) }
    }
    windows.onmessage = ({ data }) => {
      if (data.do === 'stop') { if (open) ws.send('{"do":"stop"}'); setTimeout(end, open ? 1500 : 0) }
      if (data.do === 'add') { sites = { ...sites, [data.name]: data.key }; if (open) ws.send(JSON.stringify(data)) }
    }
    connect()
    const beat = setInterval(() => {
      if (open && (Date.now() - heard > 9000 || Date.now() - going[0] > 20_000)) { ws.onclose?.(new CloseEvent('close')); return } // a dead line says nothing at all
      if (dropped) air = { ...air, sites: Object.fromEntries(Object.entries<any>(air.sites).map(([n, x]) => [n, { ...x, slow: true }])) }
      tell()
    }, 1000)
    const send = setInterval(() => {
      loud = Math.max(loud, level); level = 0
      const late = Date.now() - going[0] > 3000, go: Uint8Array[] = []
      for (const p of parts.splice(0)) {
        const kind = p[0]
        if (kind === 0 || kind === 3) setups.set(kind, p)
        if (!open) continue // the helper starts again on a whole picture
        // The internet is slower than the stream: leave out pictures up to the next whole one, never the sound.
        if (kind === 1) skipping = late
        else if (kind === 2 && late) skipping = true
        if ((kind === 1 || kind === 2) && skipping) { dropped ||= late; continue }
        go.push(p)
      }
      if (go.length) { ws.send(join(go)); going.push(Date.now()) }
    }, 120)
  })
}
