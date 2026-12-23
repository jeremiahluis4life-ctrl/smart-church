// The microphone, heard by the same live transcriber the app uses (src/listening.ts, whose turn-taking this follows in short form).
// The browser's own speech service isn't used: Brave, Opera, Firefox and browsers inside apps don't have a working one.
import { cleanWords } from '../src/brain'

const AI_URL = 'https://smart-church-ai.jeremiahluis4life.workers.dev/', RATE = 16000
// Collected on the sound thread in 128 ms pieces, and levelled, so a quiet laptop microphone is heard too
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor { b = new Float32Array(2048); n = 0; lv = 0.02
  process([[c]]) { if (!c) return true
    let e = 0; for (const x of c) e += x * x; const r = Math.sqrt(e / c.length); this.lv = r > this.lv ? r : Math.max(0.005, this.lv * 0.9985)
    const g = Math.min(20, Math.max(1, 0.25 / this.lv))
    for (const x of c) { this.b[this.n++] = Math.max(-1, Math.min(1, x * g)); if (this.n === 2048) { this.port.postMessage(this.b); this.b = new Float32Array(2048); this.n = 0 } }
    return true } })`
const loudness = (a: Float32Array) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)
function pcm(a: Float32Array) {
  const u = new Uint8Array(Int16Array.from(a, x => x * 0x7fff).buffer)
  return btoa(String.fromCharCode(...u))
}

export type Ears = { stop(): void }
/** Opens the microphone. `words` gets what is being said as it's said, then once more with `last` when the sentence ends. */
export function hear({ ready, words, level, fail }: { ready(): void; words(text: string, last: boolean): void; level(v: number): void; fail(why: 'mic' | 'none' | 'net'): void }): Ears {
  let on = true, stream: MediaStream | undefined, ctx: AudioContext | undefined, ws: WebSocket | undefined
  let open = false, waiting: Float32Array[] = [], said = '', began = 0, wrote = 0, loud = 0, hush = 0, ending = 0, tries = 0
  const stop = () => { on = false; clearTimeout(ending); stream?.getTracks().forEach(t => t.stop()); void ctx?.close().catch(() => {}); ws?.close() }
  const give = (why: Parameters<typeof fail>[0]) => { if (on) { stop(); fail(why) } }
  const send = (d: Float32Array) => ws!.send(JSON.stringify({ realtimeInput: { audio: { data: pcm(d), mimeType: `audio/pcm;rate=${RATE}` } } }))
  const turn = (start: boolean) => ws!.send(JSON.stringify({ realtimeInput: start ? { activityStart: {} } : { activityEnd: {} } }))
  const begin = () => { turn(true); open = true; said = ''; hush = 0; began = wrote = Date.now(); waiting.forEach(send); waiting = [] }
  // The sentence is over: its finished words, or the running ones when no finished ones come
  const finish = (text = '') => {
    if (!ending) return
    clearTimeout(ending); ending = 0
    const t = cleanWords(text).text.trim() || said
    if (t) words(t, true)
    if (ws?.readyState === 1) begin()
  }
  const piece = (d: Float32Array) => {
    const v = loudness(d)
    level(Math.min(1, v * 3))
    if (!open) { waiting.push(d); if (waiting.length > 120) waiting.shift(); return } // about 15 s, while connecting or between sentences
    send(d)
    loud = loud ? loud * 0.95 + v * 0.05 : v
    hush = v < loud * 0.35 || v < 0.02 ? hush + 1 : 0
    const long = Date.now() - began
    if (long > 10_000 || (said && long > 1000 && hush >= 4 && Date.now() - wrote > 700)) { open = false; turn(false); ending = window.setTimeout(finish, 1500) }
  }
  const connect = async () => {
    try {
      const res = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: true, turns: 'manual' }), signal: AbortSignal.timeout(10_000) })
      const { token, setup } = (await res.json()) as { token?: string; setup?: unknown }
      if (!token) throw Error('no pass')
      if (!on) return
      const sock = (ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`))
      const stuck = setTimeout(() => sock.close(), 10_000)
      sock.onopen = () => sock.send(JSON.stringify({ setup }))
      sock.onmessage = async e => {
        const m = JSON.parse(typeof e.data === 'string' ? e.data : await (e.data as Blob).text())
        if (!on || ws !== sock) return
        if (m.setupComplete) { clearTimeout(stuck); tries = 0; ready(); begin() }
        const c = m.serverContent
        if (c?.inputTranscription) finish(c.inputTranscription.text)
        const live = c?.interimInputTranscription?.text && cleanWords(c.interimInputTranscription.text).text.trim()
        if (live && open && live !== said) { said = live; wrote = Date.now(); words(live, false) }
      }
      sock.onclose = () => { clearTimeout(stuck); if (!on || ws !== sock) return; open = false; finish(said); again() }
    } catch { if (on) again() }
  }
  const again = () => { if (++tries > 2) give('net'); else setTimeout(() => on && connect(), 600 * tries) }

  void (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }) }
    catch (e) { return give((e as Error).name === 'NotFoundError' ? 'none' : 'mic') }
    if (!on) return stop()
    try {
      ctx = new AudioContext({ sampleRate: RATE })
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
      await ctx.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      if (!on) return
      const tap = new AudioWorkletNode(ctx, 'tap')
      tap.port.onmessage = e => on && piece(e.data as Float32Array)
      ctx.createMediaStreamSource(stream).connect(tap)
      stream.getAudioTracks()[0].onended = () => give('none')
    } catch { return give('mic') }
    void connect()
  })()
  return { stop }
}
