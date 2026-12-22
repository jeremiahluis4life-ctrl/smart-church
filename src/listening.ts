// Live listening (logic): the church's sound goes into Whisper on this computer, and every line it hears is checked
// for scripture (offline, instant) and, every few seconds, by the AI helper for verses described by meaning and quotes.
import { useCallback, useEffect, useRef, useState } from 'react'
import { BUNDLED, offlineBible, savedTranslations, type Translation } from './bible'
import { findMove, findQuoted, findLoose, findRefs, findRefsAt, findSong, type SongText } from './spot'

/** The SMΛT Church AI helper (ai/worker.js). Empty until it's deployed: listening still finds verses by reference and quoted words. */
export const AI_URL: string = import.meta.env.VITE_AI_URL ?? 'https://smart-church-ai.jeremiahluis4life.workers.dev/'

export type Quote = { text: string; author: string; source?: string }
export type Heard = { id: number; text: string; found?: string }
export type ListenStatus = 'off' | 'loading' | 'listening' | 'error'

const RATE = 16000
// Whisper invents these on silence or music.
// Made-up text instead of speech (maths, markdown, code), which the transcriber sometimes writes over music or noise.
export const GIBBERISH = /[$*\\#{}=_^|<>]/
const NOISE = /^[\s.,!?-]*$|^\[.*\]$|^\(.*\)$|^(thank you\.?|thanks for watching!?|you)$/i

// One Whisper for the whole session: once loaded, stopping and starting again is instant.
let shared: Worker | undefined
let modelReady = false
/** Load the speech model in the background (also called at startup once Listen has been used). */
export function warmUp() {
  if (!shared) {
    shared = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' })
    shared.addEventListener('message', e => {
      if (e.data.type === 'ready') modelReady = true
      if (e.data.type === 'error') { shared?.terminate(); shared = undefined; modelReady = false }
    })
    shared.postMessage({ type: 'load' })
  }
  return shared
}

/** 16 kHz mono audio → a base64 WAV file for Gemini. */
function wavBase64(audio: Float32Array) {
  const v = new DataView(new ArrayBuffer(44 + audio.length * 2))
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + audio.length * 2, true); str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true)
  v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, audio.length * 2, true)
  for (let i = 0; i < audio.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, audio[i])) * 0x7fff, true)
  const bytes = new Uint8Array(v.buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** Pick the translation the Bible tab is set to. */
export async function currentTranslation(): Promise<Translation> {
  let id = 'KJV'
  try { id = JSON.parse(localStorage.getItem('sc1:translation') ?? '"KJV"') } catch {}
  return BUNDLED.find(t => t.id === id) ?? (await savedTranslations()).find(t => t.id === id) ?? { id, code: id.replace(/^api:/, '').toUpperCase(), name: id, language: '', offline: false }
}

export function useListener({ onVerse, onQuote, onAct, here, songs, onSong }: { /** resolves to a note ("Proverbs 1 ends at verse 33") when the verse doesn't exist */ onVerse: (ref: string) => Promise<string | void> | void; onQuote: (q: Quote) => void; onAct?: (a: 'clear' | 'show') => void; /** songs to follow along with */ songs?: () => SongText[]; onSong?: (key: string, index: number) => void; /** the verse on screen now, e.g. "Ephesians 2:1" */ here?: () => string | undefined }) {
  const [status, setStatus] = useState<ListenStatus>('off')
  const [error, setError] = useState('')
  const [lines, setLines] = useState<Heard[]>([])
  const [level, setLevel] = useState(0) // how loud the input is right now, 0–1, for the meter
  const [interim, setInterim] = useState('') // words still being spoken, shown as they come
  const [ready, setReady] = useState(false) // words can come through (Gemini, or the offline model has loaded)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const stop = useRef<() => void>(() => {})
  const cb = useRef({ onVerse, onQuote, onAct, here, songs, onSong })
  cb.current = { onVerse, onQuote, onAct, here, songs, onSong }

  const refreshDevices = useCallback(() => navigator.mediaDevices?.enumerateDevices().then(d => setDevices(d.filter(x => x.kind === 'audioinput'))).catch(() => {}), [])
  useEffect(() => { refreshDevices() }, [refreshDevices])

  const start = useCallback(async (deviceId?: string) => {
    stop.current()
    setError('')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: true } })
    } catch {
      setStatus('error')
      return setError('The sound input could not be opened. Allow the microphone, or pick another input.')
    }
    refreshDevices() // names appear once the microphone is allowed
    localStorage.setItem('sc1:listenUsed', '1')
    setStatus('listening')
    localStorage.setItem('sc1:listenOn', '1') // a reload carries on listening
    setReady(!(!!AI_URL && navigator.onLine) && modelReady)
    // Without internet (and no offline model loaded yet) the card says so, and listening starts again by itself once it's back.
    const OFFLINE = 'No internet. Check the connection; listening starts again on its own when it’s back.'
    const onOffline = () => { if (!modelReady) setError(OFFLINE) }
    const onOnline = () => { start(deviceId) }
    window.addEventListener('offline', onOffline); window.addEventListener('online', onOnline)
    if (!navigator.onLine) onOffline()

    // Gemini (through the SMΛT Church AI helper) hears far better than the small offline model, so it's used whenever
    // the helper is set up and the internet is on; the offline model is the backup.
    const cloud = () => !!AI_URL && navigator.onLine
    let worker = cloud() ? undefined : warmUp()
    const ctx = new AudioContext({ sampleRate: RATE })
    // Audio pauses until the page is clicked (after a reload nobody has clicked yet) and can pause by itself (sleep, a device change).
    const PAUSED = 'Click anywhere in SMΛT Church to carry on listening.'
    const wake = () => {
      if (ctx.state === 'suspended') ctx.resume().then(() => setError(e => (e === PAUSED ? '' : e)), () => {})
      else if (ctx.state === 'running') setError(e => (e === PAUSED ? '' : e))
    }
    ctx.onstatechange = wake
    ctx.resume().catch(() => {})
    setTimeout(() => { if (alive && ctx.state === 'suspended') setError(PAUSED) }, 1500)
    addEventListener('pointerdown', wake); addEventListener('keydown', wake)
    const src = ctx.createMediaStreamSource(stream)
    // Audio is collected on the browser's audio thread, so a busy page (redrawing slides, new words) never drops pieces of speech.
    // 128 ms pieces: Google asks for about 100 ms. ScriptProcessor is the fallback where worklets aren't available.
    // It also levels the sound: a sermon played through speakers reaches a laptop mic about 10x too quiet, and the transcriber
    // skips quiet stretches whole (sentences and the scriptures in them). A slow peak follower lifts it to a steady level, up to 20x.
    const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor { b = new Float32Array(2048); n = 0; lv = 0.02
      process([i]) { const c = i[0]; if (!c) return true
        let e = 0; for (let k = 0; k < c.length; k++) e += c[k] * c[k]
        const r = Math.sqrt(e / c.length); this.lv = r > this.lv ? r : Math.max(0.005, this.lv * 0.9985)
        const g = Math.min(20, Math.max(1, 0.25 / this.lv))
        for (let k = 0; k < c.length; k++) { this.b[this.n++] = Math.max(-1, Math.min(1, c[k] * g)); if (this.n === 2048) { this.port.postMessage(this.b); this.b = new Float32Array(2048); this.n = 0 } }
        return true } })`
    let node: AudioNode
    try {
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
      await ctx.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const w = new AudioWorkletNode(ctx, 'tap')
      w.port.onmessage = e => piece(e.data as Float32Array)
      node = w
    } catch {
      const sp = ctx.createScriptProcessor(2048, 1, 1)
      sp.onaudioprocess = e => piece(new Float32Array(e.inputBuffer.getChannelData(0)))
      node = sp
    }
    let buf: Float32Array[] = [], size = 0, quiet = 0, busy = cloud() || !modelReady, alive = true, nextId = 0
    let recent = '', sinceAi = 0, lastAi = 0, ahead = 0, sang = 0 // sang: when sung lyrics last matched a song // ahead: words of the sentence in progress already sent to the AI
    const quoted = new Set<string>() // a quote shows once a session, however often it's heard again
    let current: { book: string; ch: number; v: number } | undefined // the passage on screen, for "next verse" and "verse 4"
    let inFlight = 0, order = Promise.resolve() // answers are handled in the order the speech was said
    const shown = new Map<string, number>() // what was already put in Preview, so a repeated mention doesn't replace the slide again

    const fresh = (key: string) => {
      const at = shown.get(key)
      if (at && Date.now() - at < 90_000) return false
      shown.set(key, Date.now())
      return true
    }
    const newQuote = (q: Quote) => {
      const key = `${q.author} ${q.text}`.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 6).join(' ')
      const songs = cb.current.songs?.()
      // The same author again within 3 minutes is the same quote heard again (its second half, say), not a new one.
      const by = `by ${q.author.toLowerCase()}`, at = shown.get(by)
      if (!q.text || !q.author || quoted.has(key) || (at && Date.now() - at < 180_000) || (songs?.length && findSong(q.text, songs))) return false // a hymn's words, not a quote
      quoted.add(key); shown.set(by, Date.now())
      return true
    }
    const flush = () => {
      if (busy || inFlight > 1 || size < RATE * (cloud() ? 0.8 : 2)) return
      const audio = new Float32Array(size)
      let o = 0
      for (const b of buf) { audio.set(b, o); o += b.length }
      buf = []; size = 0; quiet = 0
      let sum = 0
      for (let i = 0; i < audio.length; i += 8) sum += audio[i] * audio[i]
      if (Math.sqrt(sum / (audio.length / 8)) < 0.004) return // silence: nothing to hear
      if (cloud()) return hearOnline(audio)
      busy = true
      worker = listenOffline(worker)
      worker.postMessage({ type: 'audio', id: nextId++, audio }, [audio.buffer])
    }
    const listenOffline = (w?: Worker) => {
      if (w) return w
      const fresh = warmUp()
      fresh.addEventListener('message', onMessage)
      return fresh
    }
    const hearOnline = async (audio: Float32Array) => {
      inFlight++ // two pieces may be on their way at once, so a slow answer never holds up the next words
      const asked = fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: recent, audio: wavBase64(audio) }) })
        .then(res => { if (!res.ok) throw new Error(String(res.status)); return res.json() as Promise<{ transcript: string; verses: string[]; quotes: Quote[] }> })
      const turn = order.then(() => asked)
      order = turn.then(() => {}, () => {})
      try {
        const out = await turn
        inFlight--
        if (alive) await heard(out.transcript ?? '', out.verses, out.quotes)
      } catch {
        inFlight--
        // No answer (offline or the helper is busy): this piece goes to the offline model instead.
        if (!alive) return
        busy = true
        worker = listenOffline(worker)
        if (!modelReady) { busy = false; return }
        worker.postMessage({ type: 'audio', id: nextId++, audio }, [audio.buffer])
        return
      }
      flush()
    }
    // Live mode: the microphone streams to Google's live transcriber, words come back while they're spoken.
    let ws: WebSocket | undefined, streaming = false, settle = 0
    // Turns: Google's own speech detector stops hearing a preacher after a sentence or two, so the app marks turns itself.
    // A turn ends at a pause (about 0.5 s) after 1 s, once Google has written what was sent, so "next verse" acts at once, or at 10 s at the latest.
    // Its text is Google's final for the turn (the running words can miss the last number), or the running words if no final comes.
    // The next turn opens after that; the speech in between is held and sent then, so none is lost.
    let turnAt = 0, said = '', tail = '', loud = 0, hush = 0, held: Float32Array[] | undefined, ending: ((final?: string) => void) | undefined
    // Sound sent in a burst (held, or said while connecting) puts Google behind, as it hears in real time: pauses are skipped until it has caught up.
    let lag = 0, wrote = 0 // wrote: when Google's words last changed
    // Google sometimes stops writing in a session that is still open: no new words for 8 s while there was sound starts a fresh session (at most every 30 s).
    let talk = 0, woke = 0
    const turn = (on: boolean) => ws?.send(JSON.stringify({ realtimeInput: on ? { activityStart: {} } : { activityEnd: {} } }))
    const reopen = () => { const h = held ?? []; held = undefined; if (!streaming) return; turn(true); turnAt = Date.now(); for (const b of h) { send(b); lag += b.length } }
    const endTurn = () => {
      turn(false); held = []
      const running = said; said = ''
      clearTimeout(settle) // the live words stay up until the next ones: the final cleans up the words in the background
      const finish = (final?: string) => {
        if (ending !== finish) return
        ending = undefined
        const t = final && final.split(/\s+/).length >= running.split(/\s+/).length ? final : running
        tail = t.split(/\s+/).slice(-6).join(' ') // a reference cut between turns ("Jeremiah 6 from verse" | "14") is read whole
        if (t) heard(t)
        setTimeout(reopen, final === undefined ? 0 : 300)
      }
      ending = finish
      setTimeout(finish, 1500) // no final: carry on with the running words
    }
    // Singing: the slide follows the words, and the next slide goes up as the last line of this one is sung.
    let songAt: { key: string; index: number; at: number } | undefined
    const followSong = (t: string) => {
      const list = cb.current.songs?.()
      const m = list?.length ? findSong(t, list, songAt) : undefined
      if (!m) return false
      sang = Date.now()
      const count = list!.find(s => s.key === m.key)!.slides.length
      const index = m.end && m.index + 1 < count ? m.index + 1 : m.index
      if (songAt?.key === m.key && (index === songAt.index || (index < songAt.index && Date.now() - songAt.at < 5000))) return true // same slide, or the tail of the line just left
      songAt = { key: m.key, index, at: Date.now() }
      cb.current.onSong?.(m.key, index)
      return true
    }
    // A reference with a verse ("John 3:16") goes up as soon as the words stop changing, without waiting for the sentence to end.
    // A whole chapter ("John 1") once the words have settled, since a verse may still follow it.
    const more = /^[\s,.;!?]*(?:\d|verses?\b|vs?\b|chapter|colon|and\b|to\b|from\b|through|thru|till|until)/i // a verse may still follow
    const early = (t: string, settled = false) => {
      // …or as soon as the next word shows it isn't a verse number ("Psalm 23 says…", not "Psalm 23 verse…").
      const r = findRefsAt(t).filter(x => x.ref.includes(':') || (!more.test(x.after) && (settled || /^[\s,.;!?]*[a-z]+\s/i.test(x.after)))).at(-1)?.ref
      const now = current && `${current.book} ${current.ch}:${current.v}`
      if (!r || r === now || (!r.includes(':') && current && r === `${current.book} ${current.ch}`) || !fresh(`early ${r}`)) return
      put(r, t)
    }
    // A verse quoted word for word without its name ("For God so loved the world that he gave…"): checked against the
    // offline Bible while it's still being said, at most every 0.25 s, so it's up as soon as about 7 words match, with no AI.
    let quotedAt = 0, quotedWords = ''
    const quoteLive = async (t: string) => {
      const w = t.split(/\s+/).slice(-24).join(' ')
      if (w === quotedWords || Date.now() - quotedAt < 250) return
      quotedAt = Date.now(); quotedWords = w
      const tr = await currentTranslation()
      const bible = (tr.offline && (await offlineBible(tr.id))) || (await offlineBible('KJV'))
      const kjv = await offlineBible('KJV')
      const q = (bible && findQuoted(w, bible)) || (kjv && findLoose(w, kjv)) // word for word, else the same verse in another version's words
      if (q && alive && !(current && q === `${current.book} ${current.ch}:${current.v}`) && fresh(`early ${q}`)) put(q, t)
    }
    const put = (r: string, t: string) => {
      const p = /^(.+?) (\d+)(?::(\d+))?/.exec(r)
      const was = current
      if (p) current = { book: p[1], ch: +p[2], v: p[3] ? +p[3] : 1 }
      Promise.resolve(cb.current.onVerse(r)).then(note => { if (note) current = was })
      setLines(l => [...l.slice(-40), { id: Date.now(), text: t, found: r }]) // the bar shows the find as it's said
    }
    const pcm = (a: Float32Array) => {
      const b = new Int16Array(a.length)
      for (let i = 0; i < a.length; i++) b[i] = Math.max(-1, Math.min(1, a[i])) * 0x7fff
      const u = new Uint8Array(b.buffer)
      let s = ''
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
      return btoa(s)
    }
    const send = (a: Float32Array) => ws?.send(JSON.stringify({ realtimeInput: { audio: { data: pcm(a), mimeType: `audio/pcm;rate=${RATE}` } } }))
    const goLive = async (tries = 0): Promise<void> => {
      try {
        const res = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: true, turns: 'manual' }) })
        const { token, setup } = (await res.json()) as { token?: string; setup?: unknown }
        if (!token || !alive) throw new Error('no pass')
        const sock = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`)
        ws = sock
        sock.onopen = () => sock.send(JSON.stringify({ setup }))
        sock.onmessage = async e => {
          const m = JSON.parse(typeof e.data === 'string' ? e.data : await (e.data as Blob).text())
          if (m.setupComplete) {
            streaming = true; setReady(true); tries = 0
            turn(true); turnAt = Date.now(); said = ''; loud = 0; held = undefined; talk = 0; wrote = Date.now()
            for (const b of buf) send(b) // what was said while connecting
            lag = size
            buf = []; size = 0
          }
          const c = m.serverContent
          if (c?.inputTranscription && ending) ending(GIBBERISH.test(c.inputTranscription.text ?? '') ? '' : c.inputTranscription.text ?? '')
          if (c?.interimInputTranscription?.text && !held && !GIBBERISH.test(c.interimInputTranscription.text)) { // late words of a turn already closed are in its final
            const t = c.interimInputTranscription.text
            if (t !== said) { wrote = Date.now(); talk = 0 } // it repeats unchanged words while waiting
            setInterim(t); said = t
            if (!followSong(t)) { if (Date.now() - sang > 30_000) quoteLive(t); askAi(t) } // hymns quote scripture: not while singing // quotes and verses by meaning, asked while the sentence is still being said
            // A word after the reference means it's complete ("John 3:16 now…"): put it up at once. Otherwise wait for the words to settle.
            const w = (tail && tail + ' ') + t
            early(w.replace(/\s*\S+\s*$/, ''))
            early(w) // a chapter with the word after it complete
            clearTimeout(settle); settle = window.setTimeout(() => early(w, true), 400)
          }
        }
        sock.onclose = () => {
          streaming = false
          if (alive && ws === sock) goLive(tries + 1) // sessions end after 10 minutes: start the next one
        }
      } catch {
        if (!alive) return
        if (tries < 2) { await new Promise(r => setTimeout(r, 1500)); return goLive(tries + 1) }
        busy = false; setReady(true) // the live transcriber can't be reached: send pieces of speech instead
        setTimeout(() => { if (alive && !streaming) goLive() }, 20_000) // and try it again, so it doesn't stay asleep
      }
    }
    if (cloud()) goLive()
    currentTranslation().then(async tr => (tr.offline && (await offlineBible(tr.id))) || (await offlineBible('KJV'))).then(b => { if (b && alive) setTimeout(() => findQuoted('', b), 300); offlineBible('KJV').then(k => k && setTimeout(() => findLoose('', k), 2000)) }) // builds the word index (about 1.5 s) now, not mid-quote

    function piece(d: Float32Array) {
      if (streaming) {
        let s = 0
        for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]
        const rms = Math.sqrt(s / (d.length / 4)), long = Date.now() - turnAt
        setLevel(Math.min(1, rms * 12))
        loud = loud ? loud * 0.95 + rms * 0.05 : rms
        const quiet = rms < loud * 0.35
        hush = quiet ? hush + 1 : 0
        if (held) return void held.push(d)
        if (rms > 0.02) talk += d.length // sound, after levelling
        if (Date.now() - wrote > 8000 && talk > RATE * 3 && Date.now() - woke > 30_000) { woke = Date.now(); talk = 0; ws?.close() } // closing starts a new session
        if (lag > 0 && hush >= 2 && rms < loud * 0.2) lag -= d.length // only a real pause, never a soft syllable
        else send(d)
        if (long > 10_000 || (long > 1000 && hush >= 4 && Date.now() - wrote > 1200)) { hush = 0; endTurn() }
        return
      }
      buf.push(d); size += d.length
      while (size > RATE * 25) size -= buf.shift()!.length // while the model is still loading, keep the last 25 s
      let s = 0
      for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]
      const rms = Math.sqrt(s / (d.length / 4))
      quiet = rms < 0.01 ? quiet + d.length : 0
      setLevel(Math.min(1, rms * 12))
      // Send at a pause after 3 s of speech, or every 8 s: Whisper hears much better with a whole sentence than with fragments.
      // Gemini copes with short pieces, so words show sooner; the offline model needs whole sentences.
      if (cloud() ? (size > RATE * 0.8 && quiet > RATE * 0.2) || size > RATE * 3 : (size > RATE * 3 && quiet > RATE * 0.3) || size > RATE * 8) flush()
    }
    src.connect(node)
    node.connect(ctx.destination)

    const askAi = async (saying = '') => {
      const say = saying.split(/\s+/).filter(Boolean)
      // While a song is being sung its lyrics are not quotes ("Rock of Ages" is also Toplady's poem).
      // Whole sentences, so a quote isn't cut in two: ask when one ends, or after 14 words without an end.
      const n = sinceAi + say.length - ahead, ends = /[.!?]["”']?$/.test((say.length > ahead ? say : recent.split(/\s+/)).at(-1) ?? '')
      if (!AI_URL || !(n >= 14 || (n >= 5 && ends)) || Date.now() - lastAi < 1500 || Date.now() - sang < 30_000) return
      // Only the words not yet asked about, so a quote from a minute ago isn't found again; a few before them for context.
      const words = recent.split(/\s+/).filter(Boolean)
      const done = [...words.slice(0, words.length - sinceAi), ...say.slice(0, ahead)] // already asked about
      const fresh_ = [...words.slice(words.length - sinceAi), ...say.slice(ahead)].slice(-80).join(' ')
      const before = done.slice(-20).join(' ')
      sinceAi = 0; ahead = say.length; lastAi = Date.now()
      try {
        // Google sometimes takes 5-10 s for an answer it usually gives in under 1 s: if none comes in 2 s, ask again and take the first back.
        let got = false
        const post = () => got ? Promise.reject() : fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: fresh_, before }) })
          .then(r => (r.ok ? r.json() : Promise.reject()))
        const out = (await Promise.any([post(), new Promise(r => setTimeout(r, 2000)).then(post)])) as { verses: string[]; quotes: Quote[] }
        got = true
        if (!alive) return
        // A reference said outright ("open John 3") is handled as said; the AI's guess at a verse would replace it.
        // Put up like any other find, so "next verse" and "go back" step from it, and not again if it's already up.
        const r = !findRefs(`${before} ${fresh_}`).length && out.verses.map(v => findRefs(v)[0]).find(Boolean)
        if (r && !(current && r.replace(/-\d+$/, '') === `${current.book} ${current.ch}:${current.v}`) && !(Date.now() - (shown.get(`early ${r.replace(/-\d+$/, '')}`) ?? 0) < 90_000) && fresh(`early ${r}`)) put(r, fresh_)
        for (const q of out.quotes) if (newQuote(q)) cb.current.onQuote(q)
      } catch { /* offline: references and quoted verses still work */ }
    }

    const onMessage = async (e: MessageEvent<{ type: 'loading'; progress: number } | { type: 'ready' } | { type: 'text'; text: string } | { type: 'error'; message: string }>) => {
      const m = e.data
      if (!alive) return
      if (m.type === 'loading') return
      if (m.type === 'ready') { busy = false; setReady(true); return flush() }
      if (m.type === 'error') { busy = false; return setError(OFFLINE) } // the offline model's first download needs the internet
      busy = false
      await heard(m.text)
      flush()
    }
    /** A piece of speech came back as words: show it, and put any verse or quote it names in Preview. */
    const heard = async (text: string, aiVerses: string[] = [], aiQuotes: Quote[] = []) => {
      text = text.trim()
      for (const q of aiQuotes) if (newQuote(q)) cb.current.onQuote(q)
      if (!text || NOISE.test(text) || GIBBERISH.test(text)) return
      const before = recent
      recent = `${recent} ${text}`.split(/\s+/).slice(-90).join(' ')
      sinceAi += Math.max(0, text.split(/\s+/).length - ahead); ahead = 0
      const id = Date.now()
      setLines(l => [...l.slice(-40), { id, text }])
      const mark = (found: string) => setLines(l => l.map(x => (x.id === id ? { ...x, found } : x)))

      // A reference can be split across two pieces of audio, so the end of the last piece is read with this one.
      const tail = `${before.split(/\s+/).slice(-6).join(' ')} ${text}`
      const old = findRefs(before.split(/\s+/).slice(-6).join(' '))
      const show = (r: string) => {
        const p = /^(.+?) (\d+)(?::(\d+))?/.exec(r)
        const was = current
        if (p) current = { book: p[1], ch: +p[2], v: p[3] ? +p[3] : 1 }
        shown.set(r, Date.now())
        mark(r)
        Promise.resolve(cb.current.onVerse(r)).then(note => { if (note) { current = was; mark(note) } }) // no such verse: stay where we were
      }
      const now = current && `${current.book} ${current.ch}:${current.v}`
      // "Romans 8" said again while Romans 8:28 is up is the same passage, not a jump back to the whole chapter.
      // A chapter cut off by the end of a turn ("Romans 8 verse…") waits for the verse in the next one.
      const cut = findRefsAt(tail).filter(x => !x.ref.includes(':') && more.test(x.after)).map(x => x.ref)
      // Google's text for a turn can come after the verse in it was already put up from the running words: not again,
      // or a "next verse" said since would be undone ("Jeremiah 6:13" up early, "Jeremiah 6:13-14" in the late text).
      const early_ = (r: string) => [r, r.replace(/-\d+$/, '')].some(x => Date.now() - (shown.get(`early ${x}`) ?? 0) < 90_000)
      const ref = findRefs(tail).filter(r => !old.includes(r) && !cut.includes(r) && !(r.includes(':') && early_(r))).find(r => r !== now && !(current && r === `${current.book} ${current.ch}` && (findRefs(tail).some(x => x.startsWith(`${r}:`)) || Date.now() - (shown.get(`early ${r}`) ?? 0) < 90_000)))
      const move = !ref ? findMove(text) : undefined
      // A passage picked by hand (not heard) still answers "next" and "verse 7".
      const on = cb.current.here?.()
      const hp = on && /^(.+?) (\d+):(\d+)/.exec(on)
      if (hp) current = { book: hp[1], ch: +hp[2], v: +hp[3] }
      const said = aiVerses.map(v => findRefs(v)[0]).find(r => r && r !== now && fresh(r))
      if (ref) show(ref)
      else if (move && 'act' in move) { mark(move.act === 'clear' ? 'Cleared' : 'Shown'); cb.current.onAct?.(move.act) }
      else if (move && current) {
        if ('chapter' in move || 'chapterStep' in move) show(`${current.book} ${'chapter' in move ? move.chapter : Math.max(1, current.ch + move.chapterStep)}:1`)
        else {
          const v = 'step' in move ? Math.max(1, current.v + move.step) : move.verse
          show(`${current.book} ${current.ch}:${v}${'to' in move && move.to && move.to > v ? `-${move.to}` : ''}`)
        }
      }
      else if (followSong(text)) { /* singing */ }
      else if (said) show(said)
      else {
        const tr = await currentTranslation()
        const bible = (tr.offline && (await offlineBible(tr.id))) || (await offlineBible('KJV'))
        const quoted = bible && findQuoted(`${before.split(/\s+/).slice(-10).join(' ')} ${text}`, bible)
          || ((k => k && findLoose(text, k))(await offlineBible('KJV')))
        if (quoted && !early_(quoted) && fresh(quoted)) show(quoted) // not again if it went up while being said
        else if (!aiVerses.length) askAi()
      }
    }
    worker?.addEventListener('message', onMessage)
    if (modelReady) busy = false

    stop.current = () => {
      alive = false
      window.removeEventListener('offline', onOffline); window.removeEventListener('online', onOnline)
      removeEventListener('pointerdown', wake); removeEventListener('keydown', wake)
      node.disconnect(); src.disconnect()
      ctx.close().catch(() => {})
      stream.getTracks().forEach(t => t.stop())
      worker?.removeEventListener('message', onMessage)
      const sock = ws; ws = undefined; streaming = false
      sock?.close(1000)
      setStatus('off'); setLevel(0); setInterim('')
    }
  }, [refreshDevices])

  useEffect(() => () => stop.current(), [])
  return { status, error, lines, devices, level, ready, interim, start, stop: () => { localStorage.removeItem('sc1:listenOn'); stop.current() } }
}
