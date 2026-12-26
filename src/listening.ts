// Live listening (logic): the church's sound goes into Whisper on this computer, and every line it hears is checked
// for scripture (offline, instant) and, every few seconds, by the AI helper for verses described by meaning.
import { useCallback, useEffect, useRef, useState } from 'react'
import { type BibleData, BUNDLED, chapter, offlineBible, savedTranslations, type Translation } from './bible'
import { aboutScreen, cleanWords, noSermon, question, readRef, readSermon, wordsKey, worthAsking, asking, comesBack, names, type Decision, type Turn, type View, keepsNamed } from './brain'
import { followReader } from './follow'
import { LEVEL } from './level'
import { joinEars, misheardTeen, MORE, quickEar, quickReader } from './quick'
import { feed, keep, stopRec, pickSide } from './sermon'
import { isPrepared, prepareBible, findMove, findQuoted, findLoose, findRefs, findRefsAt, findSong, type Move, type SongText } from './spot'

/** The SMΛT Church AI helper (ai/worker.js). Empty until it's deployed: listening still finds verses by reference and quoted words. */
export const AI_URL: string = import.meta.env.VITE_AI_URL ?? 'https://smart-church-ai.jeremiahluis4life.workers.dev/'

export type Heard = { id: number; text: string; found?: string }
export type ListenStatus = 'off' | 'loading' | 'listening' | 'error'

const RATE = 16000
// Whisper invents these on silence or music.
const FAKE = /^\s*(?:none|n\/a|unknown|null)?\s*$/i
const SONG = 12_000 // after the last words sung, how long scripture in the lyrics is left alone
const NOISE = /^[\s.,!?-]*$|^\[.*\]$|^\(.*\)$|^(thank you\.?|thanks for watching!?|you)$/i

// One Whisper for the whole session: once loaded, stopping and starting again is instant.
let shared: Worker | undefined
let modelReady = false
let sermon = noSermon() // what the AI has understood of the message being preached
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

export const NETWORK = 'Network problem\nThe internet has stopped, so the AI can’t hear. Your slides still work, and listening comes back by itself.'
const BUSY = 'Listening service is busy\nYour internet is fine. It’s being tried again by itself.'

export function useListener({ onVerse, onAct, onTranslation, here, view, onSlide, songs, onSong, test, writeOnly }: { /** write the words down and do nothing else: no verses, songs or slides, and no questions to the AI about them */ writeOnly?: boolean; /** the sound test in Settings: a reload doesn't bring it back */ test?: boolean; /** resolves to a note ("Proverbs 1 ends at verse 33") when the verse doesn't exist */ onVerse: (ref: string, /** a guess: ready in Preview, never straight on the screen */ unsure?: boolean) => Promise<string | void> | void; /** "give us that in NIV" */ onTranslation?: (name: string) => void; onAct?: (a: 'clear' | 'show') => void; /** songs to follow along with */ songs?: () => SongText[]; onSong?: (key: string, index: number) => void; /** the verse on screen now, e.g. "Ephesians 2:1" */ here?: () => string | undefined; /** the item on screen and the lineup */ view?: () => View | undefined; onSlide?: (itemId: string, index: number, unsure?: boolean) => void }) {
  const [status, setStatus] = useState<ListenStatus>('off')
  const [error, setError] = useState('')
  const [lines, setLines] = useState<Heard[]>([])
  const [level, setLevel] = useState(0) // how loud the input is right now, 0–1, for the meter
  const [interim, setInterim] = useState('') // words still being spoken, shown as they come
  const [ready, setReady] = useState(false) // words can come through (Gemini, or the offline model has loaded)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const stop = useRef<() => void>(() => {})
  const cable = useRef({ label: '', drops: [] as number[] }) // the input in use, and when it was lost lately
  const cb = useRef({ onVerse, onAct, onTranslation, here, view, onSlide, songs, onSong })
  // Changes made here are told apart from someone changing the screen by hand, which ends any search still running.
  const oursAt = useRef(0), handAt = useRef(0), seen = useRef('')
  const quietly = useRef(!!writeOnly)
  quietly.current = !!writeOnly
  const ours = <A extends unknown[], R>(f?: (...a: A) => R) => f && ((...a: A) => {
    if (quietly.current) return
    oursAt.current = Date.now()
    const r = f(...a)
    if (r instanceof Promise) r.finally(() => { oursAt.current = Date.now() }).catch(() => {})
    return r
  })
  cb.current = { onVerse: ours(onVerse)!, onAct: ours(onAct), onTranslation: ours(onTranslation), here, view, onSlide: ours(onSlide), songs, onSong: ours(onSong) }
  const v = view?.(), up = `${v?.id}:${v?.index}:${here?.()}`
  if (up !== seen.current) { seen.current = up; if (Date.now() - oursAt.current > 1500) handAt.current = Date.now() }

  const refreshDevices = useCallback(() => navigator.mediaDevices?.enumerateDevices().then(d => setDevices(d.filter(x => x.kind === 'audioinput'))).catch(() => {}), [])
  useEffect(() => { refreshDevices() }, [refreshDevices])

  const start = useCallback(async (deviceId?: string, /** carrying on by itself after the sound was lost */ again = false) => {
    stop.current()
    if (!again) setError('')
    let gone = false // stopped, or started again, before the sound was open: this one must not carry on unseen
    stop.current = () => { gone = true; setStatus('off') }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: true } })
    } catch {
      if (gone) return
      if (again) { // unplugged: it goes on by itself as soon as the input is back
        const retry = setTimeout(() => start(deviceId, true), 3000)
        stop.current = () => { clearTimeout(retry); setStatus('off') }
        setStatus('listening'); setReady(true)
        return setError('Sound input lost\nCheck its cable. Listening carries on by itself once it’s back.')
      }
      setStatus('error')
      return setError('Can’t open the sound input\nAllow the microphone, or pick another input in Settings → AI.')
    }
    if (gone) return stream.getTracks().forEach(t => t.stop())
    if (!test) feed(stream)
    // Back after being lost: say so when Windows quietly moved to another microphone, or when it keeps happening.
    const label = stream.getAudioTracks()[0]?.label ?? '', was = cable.current
    was.drops = was.drops.filter(t => Date.now() - t < 120_000)
    const back = !again ? '' : was.label && label && label !== was.label ? `Sound cable unplugged\nThe AI is using “${label}” now. Plug the cable back in, then pick it in Settings → AI.`
      : was.drops.length > 1 ? 'Sound input keeps disconnecting\nIts cable looks loose or faulty. Push it in firmly, or try another cable or USB socket.' : ''
    was.label = label
    setError(back)
    if (back) setTimeout(() => setError(e => (e === back ? '' : e)), 15_000)
    refreshDevices() // names appear once the microphone is allowed
    localStorage.setItem('sc1:listenUsed', '1')
    setStatus('listening')
    if (!test) localStorage.setItem('sc1:listenOn', '1') // a reload carries on listening
    setReady(!(!!AI_URL && navigator.onLine) && modelReady)
    // Without internet (and no offline model loaded yet) the card says so, and listening starts again by itself once it's back.
    const onOffline = () => { if (!modelReady) setError(NETWORK) }
    const onOnline = () => { start(deviceId) }
    window.addEventListener('offline', onOffline); window.addEventListener('online', onOnline)
    if (!navigator.onLine) onOffline()

    // Gemini (through the SMΛT Church AI helper) hears far better than the small offline model, so it's used whenever
    // the helper is set up and the internet is on; the offline model is the backup.
    const cloud = () => !!AI_URL && navigator.onLine
    let worker = cloud() ? undefined : warmUp()
    // 'playback' (bigger sound buffers): with the default, some laptops can't keep up at 16 kHz and lose about a third of the sound, which garbles the words.
    const ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'playback' })
    // Audio pauses until the page is clicked (after a reload nobody has clicked yet) and can pause by itself (sleep, a device change).
    const PAUSED = 'Listening is paused\nClick anywhere in SMΛT Church to carry on.'
    const wake = () => {
      if (ctx.state === 'suspended') ctx.resume().then(() => setError(e => (e === PAUSED ? '' : e)), () => {})
      else if (ctx.state === 'running') setError(e => (e === PAUSED ? '' : e))
    }
    ctx.onstatechange = wake
    // Never asleep: however long the preacher takes to call a scripture, the sound must keep coming. If it stops (input unplugged, computer woken up), it starts again.
    let soundAt = Date.now()
    stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (alive) { cable.current.drops.push(Date.now()); start(deviceId, true) } })
    const guard = setInterval(() => {
      if (ctx.state === 'suspended') { soundAt = Date.now(); ctx.resume().catch(() => {}) }
      else if (Date.now() - soundAt > 6000) start(deviceId, true)
    }, 2000)
    // The screen and the computer stay on while listening. The browser drops this when the window is hidden, so it's asked for again.
    let lock: WakeLockSentinel | undefined
    const stayOn = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then(l => { if (alive) lock = l; else l.release() }).catch(() => {}) }
    stayOn(); document.addEventListener('visibilitychange', stayOn)
    ctx.resume().catch(() => {})
    setTimeout(() => { if (alive && ctx.state === 'suspended') setError(PAUSED) }, 1500)
    addEventListener('pointerdown', wake); addEventListener('keydown', wake)
    // A cable that's in but not working: total silence (even an empty hall has some noise), or sound that keeps cutting off dead.
    const DEAD = 'No sound coming in\nIf someone is speaking, check the cable at both ends and turn the output up.'
    const LOOSE = 'Sound keeps cutting out\nThe cable looks loose or faulty. Push it in firmly at both ends, or try another one.'
    let alive0 = Date.now(), cuts: number[] = []
    const checkCable = (top: number, cut: number) => {
      const t = Date.now()
      if (top > 0.0003) { alive0 = t; setError(e => (e === DEAD ? '' : e)) }
      else if (t - alive0 > 20_000) setError(e => e || DEAD)
      for (let i = 0; i < cut; i++) cuts.push(t)
      cuts = cuts.filter(x => t - x < 10_000)
      if (cuts.length > 2) setError(e => (e && e !== DEAD ? e : LOOSE))
      else if (!cuts.length) setError(e => (e === LOOSE ? '' : e))
    }
    const src = ctx.createMediaStreamSource(stream), rumble = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 }) // hum and fans are below a voice, and would hide how quiet it is
    // Audio is collected on the browser's audio thread, so a busy page (redrawing slides, new words) never drops pieces of speech.
    // 128 ms pieces: Google asks for about 100 ms. ScriptProcessor is the fallback where worklets aren't available.
    let node: AudioNode
    try {
      const url = URL.createObjectURL(new Blob([LEVEL], { type: 'text/javascript' }))
      await ctx.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const w = new AudioWorkletNode(ctx, 'tap')
      w.port.onmessage = e => { const [d, top, cut, side, voice] = e.data as [Float32Array, number, number, number, number]; if (!test) pickSide(side); checkCable(top, cut); piece(d, voice > 0.2) }
      node = w
    } catch {
      const sp = ctx.createScriptProcessor(2048, 1, 1)
      sp.onaudioprocess = e => piece(new Float32Array(e.inputBuffer.getChannelData(0)))
      node = sp
    }
    let buf: Float32Array[] = [], size = 0, quiet = 0, busy = cloud() || !modelReady, alive = true, nextId = 0
    let recent = '', sang = 0 // sang: when sung lyrics last matched a song
    // Memory for the brain: what was said (now: the stretch in progress), the passages shown, and which stretch last moved the screen.
    const turns: Turn[] = [], passages: string[] = []
    let now: Turn = { at: Date.now(), text: '' }, asks = 0, actor: Turn | undefined, actedAt = 0
    const loading = () => !!current && Date.now() - actedAt < 5000 && handAt.current < actedAt // a passage just asked for may still be on its way: it counts, not the old one on screen
    const where = () => { const c = current && `${current.book} ${current.ch}:${current.v}`; if (loading()) return c; const h = cb.current.here?.(), v = h ? undefined : cb.current.view?.(); return h ?? (v && v.kind !== 'scripture' ? `slide ${v.index + 1} of “${v.title}”` : c) } // a passage just asked for may still be loading
    let upRef = '', upAt = 0
    const putAt = new Map<string, number>() // when each passage last went up
    const stale = (r: string, t: string) => (Date.now() - upAt < 8000 && misheardTeen(upRef, r)) || comesBack(putAt.get(r.replace(/-\d+$/, '')), r, current && `${current.book} ${current.ch}`, t)
    const did = (turn: Turn, r: string) => { upRef = r; upAt = Date.now(); putAt.set(r.replace(/-\d+$/, ''), upAt); turn.did = r; actor = turn; actedAt = Date.now(); (turn.put ??= []).push(r); shown.set(r.replace(/-\d+$/, ''), Date.now()); passages.push(r); if (passages.length > 20) passages.shift() }
    let named: { ref: string; at: number } | undefined // the last passage asked for by name or number
    let current: { book: string; ch: number; v: number } | undefined // the passage on screen, for "next verse" and "verse 4"
    let inFlight = 0, order = Promise.resolve() // answers are handled in the order the speech was said
    const shown = new Map<string, number>() // what was already put in Preview, so a repeated mention doesn't replace the slide again

    // Already put up in this stretch, or in the last one when these words only come from its tail: Google's text comes late and must not undo
    // a "next verse" said since. The same verse asked for again later always counts.
    const already = (turn: Turn, r: string, text: string) => [turn, ...(findRefs(text).includes(r) ? [] : [turns.filter(t => t !== turn).at(-1)])].some(t => t?.put?.some(p => p === r || p === r.replace(/-\d+$/, ''))) || quickRefs.some(x => Date.now() - x.at < 12_000 && x.r === r.replace(/-\d+$/, ''))
    // What the quick ear did, so Gemini's words for the same speech, a second or two later, don't do it again.
    let quickAt = 0, next: Turn | undefined, wordsG = '', atG = 0 // Gemini's newest words, for the quick ear to finish
    const quickRefs: { r: string; at: number }[] = [], quickMoves: { m: string; at: number; turn: Turn; on?: string; r?: string }[] = []
    const fresh = (key: string) => {
      const at = shown.get(key)
      if (at && Date.now() - at < 25_000) return false // longer than the words are remembered; after that it's a new quote
      shown.set(key, Date.now())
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
      const asked = fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: recent, audio: wavBase64(audio) }), signal: AbortSignal.timeout(10_000) })
        .then(res => { if (!res.ok) throw new Error(String(res.status)); return res.json() as Promise<{ transcript: string; verses: string[] }> })
      const turn = order.then(() => asked)
      order = turn.then(() => {}, () => {})
      try {
        const out = await turn
        inFlight--
        if (alive) await heard(out.transcript ?? '', out.verses)
      } catch {
        inFlight--
        // No answer (offline or the helper is busy): this piece goes to the offline model instead.
        if (!alive) return
        busy = true
        worker = listenOffline(worker)
        if (!modelReady) { busy = false; buf.unshift(audio); size += audio.length; return } // kept for when the internet is back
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
    // Sound Google hasn't answered with any words yet: if the session is lost, it goes into the next one.
    let unheard: Float32Array[] = [], probed = 0
    const online = () => fetch('https://www.gstatic.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(3000) }).then(() => true, () => false)
    /** People are speaking and neither ear writes: is the internet still there? The computer itself often still says "connected". */
    const probe = async () => {
      probed = Date.now()
      const was = wrote
      if (await online() || !alive || wrote !== was || !streaming) return
      if (!modelReady) setError(NETWORK)
      woke = Date.now(); talk = 0; drop()
    }
    let quickOnly = 0, geminiOnly = 0 // since when, without a pause, only this ear has been writing words
    let talk = 0, woke = 0, nudged = 0, drop = () => {} // drop: leave this session at once; a frozen one can take many seconds to close
    // Google can repeat the last word of a stretch at the start of the next ("…two verses down." | "down."), which would move the screen twice:
    // words that come before anything was spoken in a stretch are repeats, and are cut from it.
    let spoke = false, repeats = 0
    const own = (t: string) => t.trim().split(/\s+/).slice(repeats).join(' ')
    let taken: Float32Array[] = [], voiced = 0 // the sound of this turn, sent to the brain only when its words came out as nonsense
    const turn = (on: boolean) => ws?.send(JSON.stringify({ realtimeInput: on ? { activityStart: {} } : { activityEnd: {} } }))
    const reopen = () => { taken = []; voiced = 0; repeats = 0; const h = held ?? []; held = undefined; if (!streaming) return; turn(true); turnAt = Date.now(); for (const b of h) { send(b); lag += b.length } }
    const endTurn = () => {
      turn(false); held = []
      const running = said; said = ''
      clearTimeout(settle) // the live words stay up until the next ones: the final cleans up the words in the background
      const finish = (final?: string) => {
        if (ending !== finish) return
        ending = undefined
        if (final) final = own(final)
        const t = final && final.split(/\s+/).length >= running.split(/\s+/).length ? final : running
        tail = cleanWords(t).text.split(/\s+/).slice(-6).join(' ') // a reference cut between turns ("Jeremiah 6 from verse" | "14") is read whole
        wordsG = tail; atG = Date.now()
        const c = cleanWords(t)
        if (c.bad) now.bad = true
        const n = taken.reduce((x, b) => x + b.length, 0), sound = now.bad && voiced > 8 ? new Float32Array(n) : undefined
        if (sound) { let o = 0; for (const b of taken) { sound.set(b, o); o += b.length } }
        heard(c.text, [], sound)
        setTimeout(reopen, final === undefined ? 0 : 300)
      }
      ending = finish; spoke = false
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
    // Reading along: a Bible chapter, uploaded slides or text move on as they're read out (follow.ts, on this computer).
    let place: { id: string; index: number; from?: number; at: number } | undefined, read: string[] = [], skip = 0, count = 0, readNow = false, readTo = 0
    // The same verses in the Bibles that come with the app: the reader may hold another version than the one on screen.
    let others: { id: string; count: number; texts: string[][] } | undefined
    const otherVersions = (v: View) => {
      if (v.kind !== 'scripture') return []
      if (others?.id === v.id && others.count === v.slides.length) return others.texts
      const mine = (others = { id: v.id, count: v.slides.length, texts: [] as string[][] })
      for (const id of ['KJV', 'WEB']) offlineBible(id).then(b => b && mine.texts.push((v.labels ?? []).map(l => {
        const m = /(\d+)(?:[-–](\d+))?/.exec(l.split(':')[1] ?? ''), r = readRef(l), ch = r && b.books.find(x => x.id === r.book.id)?.chapters[r.ch - 1]
        return m && ch ? ch.slice(+m[1] - 1, +(m[2] ?? m[1])).join(' ') : ''
      }))).catch(() => {})
      return mine.texts
    }
    const readAlong = (t: string, final = false) => {
      const w = t.split(/\s+/), v = cb.current.view?.()
      if (!v || v.kind === 'song') { place = undefined; skip = count = final ? 0 : w.length; return false } // songs have their own way (followSong)
      const index = place?.id === v.id && place.from === v.index && Date.now() - place.at < 2000 ? place.index : v.index // the page may not have redrawn yet
      if (place?.id !== v.id || place.index !== index) { place = { id: v.id, index, at: Date.now() }; read = []; skip = Math.min(count, w.length) } // moved by hand or by a command: only words from now on count
      const fresh = w.slice(skip), r = followReader([...read, ...fresh].slice(-90).join(' '), v.slides, index, otherVersions(v))
      if (final) { read = [...read, ...fresh].slice(-90); skip = count = 0 } else count = w.length
      if (r.reading) { readNow = true; readTo = w.length }
      // The finished text of a sentence comes after its words moved the slide: with little added since, it's still that reading, not a new quote.
      const following = r.reading || (final && readNow && fresh.length < 4)
      if (final) { readNow = false; readTo = 0 }
      if (r.to !== undefined) {
        place = { id: v.id, index: r.to, from: index, at: Date.now() }; read = []; skip = final ? 0 : w.length
        actedAt = 0 // the screen is where the reader is
        actor = now // an answer about earlier words must not pull the reader back
        cb.current.onSlide?.(v.id, r.to)
      }
      return following
    }
    // The passage "next verse" steps from: the one on screen, however it got there; none while slides or a song are up.
    const sync = () => {
      if (loading()) return cb.current.view?.()
      const on = cb.current.here?.(), p = on && /^(.+?) (\d+):(\d+)/.exec(on), v = cb.current.view?.()
      if (p) current = { book: p[1], ch: +p[2], v: +p[3] }
      else if (v && v.kind !== 'scripture') current = undefined
      return v
    }
    // A reference with a verse ("John 3:16") goes up as soon as the words stop changing, without waiting for the sentence to end.
    // A whole chapter ("John 1") once the words have settled, since a verse may still follow it.
    const more = MORE
    const early = (t: string, settled = false) => {
      // …or as soon as the next word shows it isn't a verse number ("Psalm 23 says…", not "Psalm 23 verse…").
      const r = findRefsAt(t).filter(x => x.ref.includes(':') || (!more.test(x.after) && (settled || /^[\s,.;!?]*[a-z]+\s/i.test(x.after)))).at(-1)?.ref
      const up = current && `${current.book} ${current.ch}:${current.v}`
      if (r && !r.includes(':') && Date.now() - quickAt < 1500) return // the verse may be on its way: the quick ear knows first
      if (!r || r === up || (!r.includes(':') && current && r === `${current.book} ${current.ch}`) || already(now, r, said || t)) return
      named = { ref: r, at: Date.now() }; sang = 0
      put(r, t)
    }
    // "Next verse" written by Gemini and missed by the quick ear: done now. Only that: "chapter 3" may be the start of "John chapter 3 verse 16". In a noisy hall no pause is heard, and the stretch may take 10 s to end.
    const moveNow = (t: string) => {
      const move = findMove(findRefsAt(t).filter(x => x.ref.includes(':')).at(-1)?.after ?? t), same = JSON.stringify(move)
      if (alive && move && 'step' in move && current && !quickMoves.some(x => x.m === same && (x.turn === now || Date.now() - x.at < 6000))) quickAct({ move })
    }
    // A verse quoted word for word without its name ("For God so loved the world that he gave…"): checked against the
    // offline Bible while it's still being said, at most every 0.25 s, so it's up as soon as about 7 words match, with no AI.
    // A Bible not indexed yet is left to the AI for now: indexing it here would freeze the app mid-sentence.
    const quoted = (t: string, b?: BibleData) => (b && isPrepared(b, true) ? findQuoted(t, b) : (b && prepareBible(b, true), null))
    const loosely = (t: string, b?: BibleData) => (b && isPrepared(b, false) ? findLoose(t, b, sermon.verses) : null)
    let quotedAt = 0, quotedWords = ''
    const quoteLive = async (t: string) => {
      const w = t.split(/\s+/).slice(-24).join(' ')
      if (w === quotedWords || Date.now() - quotedAt < 250) return
      quotedAt = Date.now(); quotedWords = w
      const tr = await currentTranslation()
      const bible = (tr.offline && (await offlineBible(tr.id))) || (await offlineBible('KJV'))
      const kjv = await offlineBible('KJV')
      const q = quoted(w, bible) || loosely(w, kjv) // word for word, else the same verse in another version's words
      if (q && alive && !keepsNamed(named, q, { at: Date.now(), text: t, did: now.did }) && !(current && q === `${current.book} ${current.ch}:${current.v}`) && fresh(q)) put(q, t)
    }
    const put = (r: string, t: string, turn = now, unsure = false) => {
      if (stale(r, t)) return
      const p = /^(.+?) (\d+)(?::(\d+))?/.exec(r)
      const was = current
      if (p) current = { book: p[1], ch: +p[2], v: p[3] ? +p[3] : 1 }
      did(turn, r)
      Promise.resolve(cb.current.onVerse(r, unsure)).then(note => { if (note) current = was })
      setLines(l => [...l.slice(-40), { id: Date.now(), text: t, found: unsure ? `${r}?` : r }]) // the bar shows the find as it's said
    }
    /** Where "next verse", "verse 5" or "chapter 4" leads from the passage that is up. */
    const moved = (m: Exclude<Move, { act: unknown }>, c: { book: string; ch: number; v: number }) => {
      if ('chapter' in m || 'chapterStep' in m) return `${c.book} ${'chapter' in m ? m.chapter : Math.max(1, c.ch + m.chapterStep)}:1`
      const v = 'step' in m ? Math.max(1, c.v + m.step) : m.verse
      return `${c.book} ${c.ch}:${v}${'to' in m && m.to && m.to > v ? `-${m.to}` : ''}`
    }
    let kjv: BibleData | undefined, words = '', fetched = ''
    const quickTurn = () => (ending ? (next ??= { at: Date.now(), text: '' }) : now) // Gemini is still finishing the last stretch: this belongs to the next
    const verses = (ch: string) => {
      const c = ch ? readRef(ch) : current && readRef(`${current.book} ${current.ch}`)
      return (c && kjv?.books.find(b => b.id === c.book.id)?.chapters[c.ch - 1]?.length) || 176
    }
    const quickAct = (a: { ref: string } | { move: Move }) => {
      const turn = quickTurn(), view = sync(), on = where()
      turn.on ??= on
      if ('ref' in a) {
        const r = a.ref, base = r.replace(/-\d+$/, '')
        quickRefs.push({ r: base, at: Date.now() }); if (quickRefs.length > 8) quickRefs.shift()
        if (current && (base === `${current.book} ${current.ch}:${current.v}` || r === `${current.book} ${current.ch}`)) return // up already
        named = { ref: r, at: Date.now() }; sang = 0
        return put(r, words, turn)
      }
      if ('verse' in a.move && quickRefs.some(x => Date.now() - x.at < 4000 && x.r.endsWith(`:${(a.move as { verse: number }).verse}`))) return // just put up, by both ears together
      const m = a.move, was = { m: JSON.stringify(m), at: Date.now(), turn, on }
      if (quickMoves.length > 8) quickMoves.shift()
      if ('act' in m) { quickMoves.push(was); turn.did = m.act; actor = turn; return void cb.current.onAct?.(m.act) }
      if (current) { const r = moved(m, current); if (r === `${current.book} ${current.ch}` && Date.now() - upAt < 5000) return; /* the "chapter 1" of the verse that just went up */ quickMoves.push({ ...was, r }); return put(r, words, turn) }
      const i = view && 'step' in m ? view.index + m.step : -1 // slides or a song are up
      if (view && i >= 0 && i < view.slides.length) { quickMoves.push({ ...was, r: `slide ${i + 1}` }); turn.did = `slide ${i + 1}`; actor = turn; cb.current.onSlide?.(view.id, i) }
    }
    const readQuick = quickReader(quickAct, verses)
    let joining = 0
    const join = (t: string, sure = false) => {
      clearTimeout(joining)
      const j = Date.now() - atG < 3000 ? joinEars(wordsG, t, verses) : undefined
      if (!j || quickRefs.some(x => x.r === j.ref && Date.now() - x.at < 12_000)) return
      if (j.grow && !sure) return void (joining = window.setTimeout(() => alive && join(t, true), 260))
      quickAct({ ref: j.ref })
    }
    const hearQuick = (text: string, final: boolean) => {
      const t = cleanWords(text).text.replace(/\bvers(?:es?)?\s*(?=\d)/gi, 'verse ') // Chrome writes "vers7" at times
      if (!alive || !t || quietly.current) return
      if (quickOnly < wrote || Date.now() - quickAt > 1500) quickOnly = Date.now()
      quickAt = Date.now(); words = t; setInterim(t); unheard = [] // heard, by this ear: said again in a new session it would be done twice
      quickTurn().on ??= where()
      // Bibles read online: the chapter is fetched as soon as it's named, so it's there when the verse is.
      const ch = findRefsAt(t).at(-1)?.ref.replace(/:.*/, '')
      if (ch && ch !== fetched) { fetched = ch; const c = readRef(ch); if (c) currentTranslation().then(tr => (tr.offline ? null : chapter(tr.id, c.book.id, c.ch))).catch(() => {}) }
      join(t)
      const acted = readQuick(t, final), v = cb.current.view?.()
      if (acted || followSong(t) || Date.now() - sang < SONG) return
      if (!v || v.kind === 'song' || !followReader(t.split(/\s+/).slice(-40).join(' '), v.slides, v.index, otherVersions(v)).reading) quoteLive(t) // what's read from the screen isn't a new quote
      // Asked for in other words ("the part where…"): the AI is asked now, a second before Gemini's text is ready.
      if (final && asking(t)) { const turn = quickTurn(); turn.text = t; think(turn) }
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
        const res = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: true, turns: 'manual', words: names(cb.current.view?.(), sermon) }), signal: AbortSignal.timeout(tries ? 4000 : 8000) })
        const { token, setup } = (await res.json()) as { token?: string; setup?: unknown }
        if (!token || !alive) throw new Error('no pass')
        const sock = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`)
        ws = sock
        const stuck = setTimeout(() => { if (ws === sock && !streaming) lost() }, 10_000) // no answer at all: try a new one
        sock.onopen = () => sock.send(JSON.stringify({ setup }))
        sock.onmessage = async e => {
          const m = JSON.parse(typeof e.data === 'string' ? e.data : await (e.data as Blob).text())
          if (m.setupComplete) {
            clearTimeout(stuck); streaming = true; setReady(true); tries = 0
            setError(e => (e === NETWORK || e === BUSY ? '' : e))
            turn(true); turnAt = Date.now(); said = ''; spoke = true; repeats = 0; loud = 0; held = undefined; talk = 0; wrote = Date.now()
            for (const b of buf) send(b) // what was said while connecting
            lag = size
            buf = []; size = 0
          }
          const c = m.serverContent
          if (c?.inputTranscription && ending) ending(c.inputTranscription.text ?? '')
          const live = c?.interimInputTranscription?.text ? cleanWords(c.interimInputTranscription.text) : undefined
          if (live?.bad && !held) now.bad = true
          if (live?.text && !held) { // late words of a turn already closed are in its final
            if (!spoke) repeats = live.text.trim().split(/\s+/).length
            const t = own(live.text)
            if (!t) return
            if (t !== said) { if (geminiOnly < quickAt || Date.now() - wrote > 1500) geminiOnly = Date.now(); wrote = Date.now(); talk = 0; unheard = [] } // it repeats unchanged words while waiting
            if (Date.now() - quickAt > 4000) setInterim(t)
            said = t
            now.on ??= where(); now.text = t
            if (quietly.current) return
            if (!followSong(t) && Date.now() - sang > SONG && !readAlong(t)) quoteLive(t.split(/\s+/).slice(Math.max(0, readTo - 2)).join(' ')) // hymns quote scripture: not while singing; and what was read from the screen isn't a new quote
            // A word after the reference means it's complete ("John 3:16 now…"): put it up at once. Otherwise wait for the words to settle.
            const w = (tail && tail + ' ') + t
            if (w !== wordsG) { wordsG = w; atG = Date.now() }
            early(w.replace(/\s*\S+\s*$/, ''))
            early(w) // a chapter with the word after it complete
            clearTimeout(settle); settle = window.setTimeout(() => { early(w, true); moveNow(t) }, 400)
          }
        }
        const lost = () => {
          clearTimeout(stuck)
          if (!alive || ws !== sock) return
          const wasOn = streaming
          ws = undefined; streaming = false; sock.close()
          // What was being said isn't lost: its words are used, and sound held back goes into the next session.
          if (ending) ending()
          else if (said) { const t = said; said = ''; heard(cleanWords(t).text) }
          if (Date.now() - wrote > 2000) for (const b of unheard) { buf.push(b); size += b.length }
          unheard = []
          if (held) { for (const b of held) { buf.push(b); size += b.length } held = undefined }
          if (wasOn) goLive(); else setTimeout(() => { if (alive && !ws) goLive() }, Math.min(1000 * (tries + 1), 10_000)) // turned away: not again at once
        }
        drop = lost
        sock.onclose = lost // sessions end after 10 minutes: start the next one
      } catch {
        if (!alive) return
        // Say whose fault it is, so nobody blames the app for the network, or the network for a busy service.
        if (!modelReady) online().then(ok => { if (alive && !streaming && (!ok || tries >= 2)) setError(e => (!e || e === NETWORK || e === BUSY ? (ok ? BUSY : NETWORK) : e)) })
        if (tries < 2) { await new Promise(r => setTimeout(r, 1500)); return goLive(tries + 1) }
        busy = false; setReady(true) // the live transcriber can't be reached: send pieces of speech instead
        setTimeout(() => { if (alive && !streaming) goLive() }, 5000) // and try it again, so it doesn't stay asleep
      }
    }
    if (cloud()) goLive()
    // The word index is built now, not mid-quote. The KJV serves both; another offline Bible is added after it.
    offlineBible('KJV').then(async k => {
      kjv = k
      if (k) { await prepareBible(k, true); await prepareBible(k, false) }
      const tr = await currentTranslation(), own = tr.offline && tr.id !== 'KJV' ? await offlineBible(tr.id) : undefined
      if (own && alive) await prepareBible(own, true)
    })

    function piece(d: Float32Array, voice = true) {
      soundAt = Date.now()
      if (streaming) {
        let s = 0
        for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]
        const rms = Math.sqrt(s / (d.length / 4)), long = Date.now() - turnAt
        setLevel(Math.min(1, Math.max(0, rms - 0.02) * 4.5)) // speech is levelled to about 0.25
        loud = loud ? loud * 0.95 + rms * 0.05 : rms
        const quiet = rms < loud * 0.35
        hush = quiet ? hush + 1 : 0
        if (!quiet) spoke = true
        if (held) return void held.push(d)
        taken.push(d); if (voice && rms > 0.02) { voiced++; talk += d.length }
        // The ears watch each other: words from one, while the other writes nothing for seconds, mean the other is stuck.
        const t = Date.now(), last = Math.max(wrote, quickAt)
        if (t - last > 3000 && talk > RATE && t - probed > 5000) probe()
        const behind = quickOnly > wrote && quickAt - quickOnly > 2500 && t - quickOnly > 4000
        if ((behind && t - woke > 12_000) || (t - wrote > 8000 && talk > RATE * 3 && t - woke > 30_000)) { woke = t; talk = 0; drop(); return piece(d, voice) } // starts a new session, and this sound waits for it
        if (quickAt && geminiOnly > quickAt && wrote - geminiOnly > 2500 && t - nudged > 12_000) { nudged = t; ear.again() }
        if (lag > 0 && hush >= 2 && rms < loud * 0.2) lag -= d.length // only a real pause, never a soft syllable
        else { send(d); unheard.push(d); if (unheard.length > 195) unheard.shift() } // 25 s
        if (long > 10_000 || (long > 1000 && hush >= 4 && Date.now() - wrote > 1200)) { hush = 0; endTurn() }
        return
      }
      buf.push(d); size += d.length
      while (size > RATE * 25) size -= buf.shift()!.length // while the model is still loading, keep the last 25 s
      let s = 0
      for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]
      const rms = Math.sqrt(s / (d.length / 4))
      quiet = rms < 0.01 ? quiet + d.length : 0
      setLevel(Math.min(1, Math.max(0, rms - 0.02) * 4.5)) // speech is levelled to about 0.25
      // Send at a pause after 3 s of speech, or every 8 s: Whisper hears much better with a whole sentence than with fragments.
      // Shorter ones would also use up the free limit (15 a minute) at once.
      if (cloud() ? (size > RATE * 3 && quiet > RATE * 0.3) || size > RATE * 6 : (size > RATE * 3 && quiet > RATE * 0.3) || size > RATE * 8) flush()
    }
    src.connect(rumble).connect(node)
    const still = new GainNode(ctx, { gain: 0 }), levelled = ctx.createMediaStreamDestination()
    node.connect(still).connect(ctx.destination) // keeps it running, unheard
    node.connect(levelled)
    const ear = quickEar(levelled.stream.getAudioTracks()[0], hearQuick)

    // The brain: asked when a stretch of speech ends (once each: the free limit is 500 a day), with the last minute of speech and what's been on screen,
    // so it understands requests in any words, spread over pauses ("Genesis 3"… "from five") or pointing back ("the one before").
    /** The last scripture said in these words is up, and nothing was asked after it: a slow answer could only pull the screen back. */
    const settledBy = (turn: Turn) => {
      const last = findRefsAt(turn.text).filter(x => x.ref.includes(':')).at(-1), base = last?.ref.replace(/-\d+$/, '')
      return !!last && !asking(last.after) && (!!turn.put?.some(p => p.replace(/-\d+$/, '') === base) || quickRefs.some(x => x.r === base && Date.now() - x.at < 15_000))
    }
    /** Only "give me the next verse" or the like, with a passage up: that's done already, and the AI would move on a second time. */
    const justMove = (t: string) => !!current && !!findMove(t) && t.trim().split(/\s+/).length <= 6 && !/\b(?:no|not|don['’]?t)\b/i.test(t)
    const think = async (turn: Turn, audio?: Float32Array, must = false) => {
      if (!audio && (settledBy(turn) || justMove(turn.text))) return
      if (quietly.current) return
      const key = wordsKey(turn.text)
      // Not while a song is being sung: hymns quote scripture.
      if (!cloud() || (!audio && (key === turn.asked || (!must && !worthAsking(turn.text)))) || Date.now() - sang < SONG) return
      turn.asked = key
      const n = ++asks
      const body = JSON.stringify({ brain: { ...question(turn, turns, passages, (await currentTranslation()).code, sermon, cb.current.view?.()), audio: audio && wavBase64(audio) } })
      const began = Date.now()
      // Over when fuller words of the same sentence were answered, something said later or someone's hand moved the screen.
      const over = () => !alive || quietly.current || (turn.answered ?? 0) > n || (actor && actor.at > turn.at) || handAt.current > began
        // The preacher may be waiting, so it never gives up: the helper keeps adding models until one answers, and if none does it's asked again, for half a minute at most.
        let out: Decision | undefined
        for (let wait = 500; !out && !over() && asks - n <= 5 && Date.now() - began < 30_000; wait = Math.min(wait * 2, 4000)) {
          out = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(9000) }).then(r => (r.ok ? r.json() : undefined)).catch(() => undefined)
          if (!out) await new Promise(r => setTimeout(r, wait))
        }
        // An answer goes up as soon as it's here. It never waits for newer questions: a preacher who keeps talking always has one open,
        // so the verse would never show. A newer answer simply replaces it, and one already up is never undone by an older one (over).
        if (!out || over()) return
        const named = findRefs(turn.text)
        if (out.ref && named.includes(out.ref) && named.at(-1) !== out.ref) return // a later scripture was said since
        const late = Date.now() - began > 12_000 && asks > n // they went on talking for long: it waits in Preview instead of cutting in
        turn.answered = n
        if (out.heard && !FAKE.test(out.heard)) {
          const heard = out.heard, was = turn.text
          turn.text = heard // what was meant, for later questions
          setInterim(t => (t && wordsKey(t) === wordsKey(was) ? heard : t)) // and on the bar, while those words are still up
        }
        turn.sorted = out.action !== 'none'
        await follow(out, turn, late)
    }
    // Following the sermon: about once a minute the AI brings its notes up to date (topic, story, point) and names the passages it expects,
    // so the brain knows what "the father ran to him" is about, and those verses are recognised from fewer words.
    let unread = '', noting = false
    const study = async () => {
      if (Date.now() - sermon.at > 45 * 60_000) sermon = noSermon() // another service
      if (noting || !cloud() || unread.split(' ').length < 40 || Date.now() - sermon.at < 50_000 || Date.now() - sang < SONG) return
      const said = unread
      noting = true; unread = ''
      try {
        const res = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sermon: { notes: sermon.notes, said, shown: passages.slice(-10).join(', ') } }) })
        if (!res.ok) throw new Error(String(res.status))
        const out = await res.json()
        if (!alive) return
        if (!out.notes) return void (sermon.at = Date.now())
        sermon = readSermon(out)
        // Bibles read online: fetch the expected chapters now, so the verse is up at once when it comes.
        const tr = await currentTranslation()
        if (!tr.offline) for (const c of new Set(sermon.expect.slice(0, 4).map(x => x.replace(/:.*/, '')))) { const r = readRef(c); if (r) chapter(tr.id, r.book.id, r.ch) }
      } catch { sermon.at = Date.now(); unread = `${said} ${unread}`.slice(-4000) } // busy or offline: again in a minute, with these words
      finally { noting = false }
    }
    const follow = async (d: Decision, turn: Turn, late = false) => {
      const sure = d.sure !== false
      if (d.action === 'clear' || d.action === 'show') { if (sure && !late && (d.action === 'show' || aboutScreen(turn.text)) && turn.did !== d.action) { turn.did = d.action; actor = turn; cb.current.onAct?.(d.action) } return }
      if (d.action === 'translation') { if (sure && d.translation && turn.did !== d.translation) { turn.did = d.translation; actor = turn; cb.current.onTranslation?.(d.translation) } return }
      if (d.action === 'slide') {
        const v = cb.current.view?.(), item = v && (d.item ? v.lineup[d.item - 1] : v.lineup.find(x => x.id === v.id))
        if (!v || !item) return
        const index = Math.max(0, Math.min(item.count, d.slide || 1) - 1), key = `${item.title}, slide ${index + 1}`
        if (turn.did === key || (v.id === item.id && v.index === index)) return // up already
        turn.did = key; actor = turn; actedAt = 0
        cb.current.onSlide?.(item.id, index, !sure || late)
        setLines(l => [...l.slice(-40), { id: Date.now(), text: turn.text, found: sure ? key : `${key}?` }])
        return
      }
      if (d.action !== 'open' && d.action !== 'quote') return
      const r = readRef(d.ref)
      if (!r) return
      if (r.last) r.text = `${r.book.name} ${r.ch}:${(await chapter((await currentTranslation()).id, r.book.id, r.ch))?.length ?? 1}`
      const base = r.text.replace(/-\d+$/, ''), did = turn.did?.replace(/-\d+$/, ''), now = where()
      if (base === did || base === now || (!base.includes(':') && (did ?? now)?.startsWith(`${base}:`))) return void (d.action === 'open' && (actor = turn)) // it's up already, so an older search is over
      // A verse only quoted or mentioned goes up when it's certain, once in a while, and never over one asked for in the same breath.
      if (keepsNamed(named, base, turn)) return
      if (d.action === 'quote' && (!sure || turn.did || !fresh(base))) return
      put(r.text, turn.text, turn, !sure || late)
    }

    const onMessage = async (e: MessageEvent<{ type: 'loading'; progress: number } | { type: 'ready' } | { type: 'text'; text: string } | { type: 'error'; message: string }>) => {
      const m = e.data
      if (!alive) return
      if (m.type === 'loading') return
      if (m.type === 'ready') { busy = false; setReady(true); setError(e => (e === NETWORK || e === BUSY ? '' : e)); return flush() } // the one on this computer hears now
      if (m.type === 'error') { busy = false; worker = undefined; return setError(NETWORK) } // the offline model's first download needs the internet
      busy = false
      await heard(m.text)
      flush()
    }
    /** A piece of speech came back as words: show it, and put any verse it names in Preview. */
    const heard = async (text: string, aiVerses: string[] = [], sound?: Float32Array) => {
      text = cleanWords(text.trim()).text
      const turn = now
      now = next ?? { at: Date.now(), text: '' }; next = undefined
      if (!text || NOISE.test(text)) { if (sound) { turn.on ??= where(); turns.push(turn); think(turn, sound) } return }
      turn.text = text; turn.on ??= where()
      turns.push(turn); if (turns.length > 30) turns.shift()
      const before = recent
      recent = `${recent} ${text}`.split(/\s+/).slice(-90).join(' ')
      const id = Date.now()
      setLines(l => [...l.slice(-40), { id, text }])
      if (!test) keep(text)
      if (quietly.current) return
      const mark = (found: string) => setLines(l => l.map(x => (x.id === id ? { ...x, found } : x)))

      // A reference can be split across two pieces of audio, so the end of the last piece is read with this one.
      const tail = `${before.split(/\s+/).slice(-6).join(' ')} ${text}`
      const old = findRefs(before.split(/\s+/).slice(-6).join(' '))
      const show = (r: string) => {
        if (stale(r, text)) return
        const p = /^(.+?) (\d+)(?::(\d+))?/.exec(r)
        const was = current
        if (p) current = { book: p[1], ch: +p[2], v: p[3] ? +p[3] : 1 }
        mark(r); did(turn, r)
        Promise.resolve(cb.current.onVerse(r)).then(note => { if (note) { current = was; mark(note) } }) // no such verse: stay where we were
      }
      const at = current && `${current.book} ${current.ch}:${current.v}`
      // "Romans 8" said again while Romans 8:28 is up is the same passage, not a jump back to the whole chapter.
      // A chapter cut off by the end of a turn ("Romans 8 verse…") waits for the verse in the next one.
      const cut = findRefsAt(tail).filter(x => !x.ref.includes(':') && more.test(x.after)).map(x => x.ref)
      // Google's text for a turn can come after the verse in it was already put up from the running words: not again,
      // or a "next verse" said since would be undone ("Jeremiah 6:13" up early, "Jeremiah 6:13-14" in the late text).
      const newest = findRefs(tail).at(-1) ?? '' // with a newer passage said after it, an earlier one is old news
      const ref = findRefs(tail).filter(r => (r === newest || r.startsWith(`${newest}:`)) && !old.includes(r) && !cut.includes(r) && !(r.includes(':') && already(turn, r, text))).find(r => r !== at && !(current && r === `${current.book} ${current.ch}` && (findRefs(tail).some(x => x.startsWith(`${r}:`)) || already(turn, r, text))))
      // The "verse 16" of a whole reference ("John 3 verse 16") isn't a command to the passage that's up: only what's said after it can be.
      let move = !ref ? findMove(findRefsAt(text).filter(x => x.ref.includes(':')).at(-1)?.after ?? text) : undefined
      const same = move && JSON.stringify(move), late = quickMoves.filter(x => x.m === same && Date.now() - x.at < 12_000), quick = late.find(x => x.turn === turn) ?? late[0]
      if (quick) { // done already, as it was said
        quickMoves.splice(0, quickMoves.length, ...quickMoves.filter(x => (quick.turn === turn ? x.turn !== turn : x !== quick)))
        if (quick.turn !== turn) { turn.on = quick.on; turn.did ??= quick.r }
        move = undefined
      }
      const view = sync() // a passage picked by hand (not heard) still answers "next" and "verse 7"
      const said = aiVerses.map(v => findRefs(v)[0]).find(r => r && r !== at && fresh(r))
      const wasReading = readNow, unreadPart = text.split(/\s+/).slice(Math.max(0, readTo - 2)).join(' ')
      const following = Date.now() - sang > SONG && readAlong(text, true)
      if (ref) { named = { ref, at: Date.now() }; sang = 0; show(ref) }
      else if (move && 'act' in move) { mark(move.act === 'clear' ? 'Cleared' : 'Shown'); turn.did = move.act; actor = turn; cb.current.onAct?.(move.act) }
      else if (quick) { /* moved already */ }
      else if (move && current) show(moved(move, current))
      else if (move && 'step' in move && view && !current) { // "next slide" with slides or a song up
        const i = view.index + move.step
        if (i >= 0 && i < view.slides.length) { turn.did = `slide ${i + 1}`; actor = turn; mark(`Slide ${i + 1}`); cb.current.onSlide?.(view.id, i) }
      }
      else if (followSong(text)) { /* singing */ }
      else if (following) { /* reading what's on screen */ }
      else if (said && !keepsNamed(named, said, turn)) show(said)
      else {
        const tr = await currentTranslation()
        const bible = (tr.offline && (await offlineBible(tr.id))) || (await offlineBible('KJV'))
        const q = quoted(wasReading ? unreadPart : `${before.split(/\s+/).slice(-10).join(' ')} ${text}`, bible)
          || loosely(wasReading ? unreadPart : text, await offlineBible('KJV'))
        if (q && !keepsNamed(named, q, turn) && fresh(q)) show(q) // not again if it went up while being said
      }
      if (!turn.sorted && (!following || ref || move)) think(turn, sound, !!move && !current && !!view) // "the second verse" of a song or slides: only the AI knows where that is
      if (Date.now() - sang > SONG) unread = `${unread} ${text}`.trim().slice(-4000)
      study()
    }
    worker?.addEventListener('message', onMessage)
    if (modelReady) busy = false

    const close = () => {
      alive = false
      window.removeEventListener('offline', onOffline); window.removeEventListener('online', onOnline)
      removeEventListener('pointerdown', wake); removeEventListener('keydown', wake)
      clearInterval(guard); document.removeEventListener('visibilitychange', stayOn); lock?.release().catch(() => {})
      ear.stop(); node.disconnect(); src.disconnect()
      ctx.close().catch(() => {})
      stream.getTracks().forEach(t => t.stop())
      worker?.removeEventListener('message', onMessage)
      const sock = ws; ws = undefined; streaming = false
      sock?.close(1000)
    }
    if (gone) return close()
    stop.current = () => { close(); setStatus('off'); setLevel(0); setInterim('') }
  }, [refreshDevices, test])

  useEffect(() => () => stop.current(), [])
  return { status, error, lines, devices, level, ready, interim, start, stop: () => { if (!test) { localStorage.removeItem('sc1:listenOn'); stopRec(); feed() } stop.current() } }
}
