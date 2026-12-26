// Sermons kept on this computer: the words the AI heard (cleaned up a piece at a time) and, when asked for, a recording.
// Nothing here is waited for by the listener, so keeping the words can't slow a verse down.
import { useSyncExternalStore } from 'react'
import { kv } from './bible.ts'

export type Part = { /** as heard */ raw: string; /** cleaned up by the AI, or typed */ text?: string; mine?: boolean }
export type Rec = { type: string; secs: number; pieces: number; bytes: number }
export type Sermon = { id: string; at: number; last: number; title: string; parts: Part[]; recs: Rec[] }

const PIECE = 3000 // letters in a part: about four minutes of preaching, one question to the AI
const GAP = 20 * 60_000 // nothing said for this long: the next words are another sermon

/** Words just heard, added to the part being filled; a full, cleaned or edited part is left alone and a new one begins. */
export function addWords(s: Sermon, words: string, at: number): Sermon {
  const end = s.parts.at(-1), open = end && end.text === undefined && end.raw.length < PIECE
  // A new paragraph where the preacher paused, or at the end of a phrase once this one is long. (The words come after they're said: their own time isn't a pause.)
  const para = end?.raw.split('\n').at(-1) ?? '', pause = at - s.last - words.split(/\s+/).length * 400
  const gap = (pause > 3000 && para.length > 120) || (para.length > 450 && /[.?!]["”’]?$/.test(para)) || para.length > 800 ? '\n\n' : ' '
  return { ...s, last: at, parts: open ? [...s.parts.slice(0, -1), { ...end, raw: `${end.raw}${gap}${words}` }] : [...s.parts, { raw: words }] }
}
/** Any paragraph still too long to read easily is split where a sentence ends. */
export const paragraphs = (t: string) => t.split(/\n+/).map(p => (p.length < 800 ? p : p.replace(/([^]{350,}?[.?!]["”’]?) (?=[^]{150})/g, '$1\n\n'))).join('\n\n')
/** The AI must tidy, not shorten or add: an answer far from the length it was given isn't used. */
export function tidied(raw: string, text: unknown) {
  const n = (t: string) => t.split(/\s+/).filter(Boolean).length
  return typeof text === 'string' && n(text) >= n(raw) * 0.55 && n(text) <= n(raw) * 1.25 + 5 ? paragraphs(text.trim()) : undefined
}
export const words = (p: Part) => p.text ?? paragraphs(p.raw)
export const clock = (secs: number) => { const s = Math.max(0, Math.floor(secs)), h = Math.floor(s / 3600), two = (n: number) => String(n).padStart(2, '0'); return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}` }

type State = { all: Sermon[]; /** the recording being made */ rec?: { id: string; at: number }; tidy: '' | 'busy' | 'failed' | /** the AI's free allowance for today is used up */ 'spent' }
let state: State = { all: [], tidy: '' }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach(f => f()) }
export const useSermons = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => state)

const keys = (from: string) => IDBKeyRange.bound(from, `${from}\uffff`)
const loaded = typeof indexedDB === 'undefined' ? Promise.resolve() : kv<Sermon[]>('readonly', s => s.getAll(keys('sermon:'))).then(all => set({ all: all.sort((a, b) => b.at - a.at) }), () => {})

const unsaved = new Set<string>()
let saving = 0
const save = () => { saving = 0; for (const id of unsaved) { const s = state.all.find(x => x.id === id); if (s) kv('readwrite', st => st.put(s, `sermon:${id}`)).catch(() => {}) } unsaved.clear() }
if (typeof addEventListener !== 'undefined') addEventListener('pagehide', save)
function change(id: string, f: (s: Sermon) => Sermon) {
  set({ all: state.all.map(s => (s.id === id ? f(s) : s)) })
  unsaved.add(id)
  saving ||= window.setTimeout(save, 1000)
}
/** Only the sound was recorded: no words. */
export const soundOnly = (s: Sermon) => !s.parts.length && s.recs.length > 0
function current(at = Date.now(), fresh = false) {
  const s = state.all[0]
  if (s && !fresh && (state.rec?.id === s.id || (at - s.last < GAP && (!soundOnly(s) || tape?.id === s.id)))) return s
  const add: Sermon = { id: crypto.randomUUID(), at, last: at, title: '', parts: [], recs: [] }
  set({ all: [add, ...state.all] })
  return add
}

/** Called with every finished phrase. */
export function keep(text: string) {
  const at = Date.now()
  loaded.then(() => {
    const s = current(at)
    change(s.id, x => addWords(x, text, at))
    const now = state.all.find(x => x.id === s.id)!
    if (now.parts.at(-1)!.raw.length >= PIECE) tidy(s.id)
  })
}
export const rename = (id: string, title: string) => change(id, s => ({ ...s, title }))
export const edit = (id: string, i: number, text: string) => change(id, s => ({ ...s, parts: s.parts.map((p, k) => (k === i ? { ...p, text, mine: true } : p)) }))

/** Someone is about to type in this part: its words stay put (new ones go into the next part) and the AI leaves it alone. */
export const hold = (id: string, i: number) => { if (state.all.find(s => s.id === id)?.parts[i]?.text === undefined) change(id, s => ({ ...s, parts: s.parts.map((p, k) => (k === i ? { ...p, text: words(p) } : p)) })) }
/** Left without changing a word: it can be cleaned up after all. */
export const release = (id: string, i: number) => change(id, s => ({ ...s, parts: s.parts.map((p, k) => (k === i && !p.mine && p.text === words({ raw: p.raw }) ? { raw: p.raw } : p)) }))

/** Clean up the parts that are full, one at a time; `upTo`: also the ones before this that aren't full (all of them, once the sermon is over). */
export async function tidy(id: string, upTo = 0) {
  if (state.tidy === 'busy') return
  const { AI_URL } = await import('./listening')
  const next = () => { const parts = state.all.find(s => s.id === id)?.parts ?? []; return parts.findIndex((p, i) => p.text === undefined && (i < upTo || i < parts.length - 1 || p.raw.length >= PIECE)) }
  if (!AI_URL || next() < 0) return
  set({ tidy: 'busy' })
  for (let i = next(); i >= 0; i = next()) {
    const parts = state.all.find(s => s.id === id)!.parts, raw = parts[i].raw
    try {
      const res = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clean: raw, before: i ? words(parts[i - 1]).slice(-300) : '', debug: true }), signal: AbortSignal.timeout(30_000) })
      const out = await res.json()
      if (typeof out.text !== 'string') return set({ tidy: spent(out.tried) ? 'spent' : 'failed' }) // busy, offline, or a helper without this yet: the words stay as heard, and it's tried again later
      const text = tidied(raw, out.text) ?? raw
      // Words added or typed while the AI was answering win.
      change(id, s => ({ ...s, parts: s.parts.map((p, k) => (k === i && p.text === undefined && p.raw === raw ? { ...p, text } : p)) }))
    } catch { return set({ tidy: 'failed' }) }
    if (next() >= 0) await new Promise(r => setTimeout(r, upTo ? 1500 : 5000)) // while the preacher is speaking, the helper stays free for verses
  }
  set({ tidy: '' })
}
/** Every AI model the helper tried ("gemini-3.1-flash-lite 429 day") has nothing left today. */
export const spent = (tried?: string[]) => !!tried?.length && tried.every(t => t.endsWith('429 day'))
/** When Google's daily allowance starts again, midnight in California, as this computer's time. */
export function backAt(now = new Date()) {
  const [h, m] = now.toLocaleTimeString('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit' }).split(':').map(Number)
  return new Date(now.getTime() + (24 * 60 - h * 60 - m) * 60_000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}
export type Bit = { is: 'same' | 'out' | 'in'; t: string }
const same = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '') || w
/** Word by word, what was taken out and put in. Capitals, commas and new paragraphs alone don't count. */
export function changes(before: string, after: string): Bit[] {
  const a = before.match(/\S+/g) ?? [], b = after.match(/\n+|\S+/g) ?? [], A = a.map(same), B = b.map(w => (w[0] === '\n' ? w : same(w))), W = b.length + 1
  const most = new Uint16Array((a.length + 1) * W) // the longest run of kept words from here on
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) most[i * W + j] = A[i] === B[j] ? most[(i + 1) * W + j + 1] + 1 : Math.max(most[(i + 1) * W + j], most[i * W + j + 1])
  const bits: Bit[] = [], add = (is: Bit['is'], t: string) => { const end = bits.at(-1); if (end?.is === is) end.t += /\n$/.test(end.t) || t[0] === '\n' ? t : ` ${t}`; else bits.push({ is, t }) }
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (b[j]?.[0] === '\n') add('same', b[j++])
    else if (i < a.length && j < b.length && A[i] === B[j]) { add('same', b[j]); i++; j++ }
    else if (i < a.length && (j >= b.length || most[(i + 1) * W + j] >= most[i * W + j + 1])) add('out', a[i++])
    else add('in', b[j++])
  }
  return bits
}
const known = new WeakMap<Part, Bit[]>()
export const changed = (p: Part) => { if (p.text === undefined) return []; const was = known.get(p) ?? changes(p.raw, p.text); known.set(p, was); return was }
/** How many places changed: an old word and the new one in its place are one. */
export const places = (parts: Part[]) => parts.reduce((n, p) => n + changed(p).filter((x, i, all) => x.is !== 'same' && (all[i - 1]?.is ?? 'same') === 'same').length, 0)

/** The AI cleanup button: the whole sermon again, typed corrections included. `undo` puts it back as it was; `done` says why the AI stopped, or nothing when it got through all of it. */
export function cleanAll(id: string) {
  const was = state.all.find(s => s.id === id)!.parts
  change(id, s => ({ ...s, parts: s.parts.map(p => ({ raw: words(p) })) }))
  const done = tidy(id, was.length).then(() => state.tidy)
  const undo = () => change(id, s => ({ ...s, parts: s.parts.map((p, i) => {
    const w = was[i], more = w && p.raw.slice(words(w).length) // said since: kept
    return !w ? p : { ...w, raw: w.raw + more, ...(w.text !== undefined && { text: w.text + more }) }
  }) }))
  return { undo, done }
}

// ---- Recording ----

let input: MediaStream | undefined, louder = 0
let own: MediaStream | undefined // opened here, to record without the AI
let tape: { ctx: AudioContext; to: MediaStreamAudioDestinationNode; sides: GainNode[]; src?: MediaStreamAudioSourceNode; recorder: MediaRecorder; id: string; /** when it began, moved on by every pause */ at: number; paused?: number; done: () => void } | undefined
/** The sound the listener is using; it changes when a cable comes out and goes back in, and the recording carries on. */
export function feed(stream?: MediaStream) {
  if (own && stream !== own) { own.getTracks().forEach(t => t.stop()); own = undefined }
  input = stream
  if (!tape) return
  tape.src?.disconnect(); tape.src = undefined
  if (!stream) return stopRec()
  const split = tape.ctx.createChannelSplitter(2)
  tape.src = tape.ctx.createMediaStreamSource(stream)
  tape.src.connect(split)
  tape.sides.forEach((g, i) => split.connect(g, i))
}
/** Unplugged with no AI to wait for it: what's recorded so far is kept. */
const watch = (mine: MediaStream) => mine.getAudioTracks()[0].addEventListener('ended', () => { if (own === mine) stopRec() })
/** The AI is being turned off. A recording that's running carries on without a gap, holding on to the same sound itself; only Record stops it. */
export function handOver() {
  if (own) return // it already has its own
  if (!tape || tape.paused || input?.getAudioTracks()[0]?.readyState !== 'live') { stopRec(); return feed() }
  const mine = input.clone()
  feed(mine); own = mine; watch(mine)
}
/** Which side of the cable carries the preacher: only that one is recorded, as mixing them can cancel the voice out. */
export function pickSide(n: number) {
  if (n === louder) return
  louder = n
  tape?.sides.forEach((g, i) => g.gain.setTargetAtTime(i === n ? 1 : 0, tape!.ctx.currentTime, 0.02))
}
export async function startRec(onEnd: (problem?: string) => void) {
  await loaded
  if (tape && !tape.paused) return
  if (tape?.paused && current().id === tape.id) { // the same sermon: one recording, carried on
    tape.at += Date.now() - tape.paused; tape.paused = undefined
    tape.recorder.resume()
    return set({ rec: { id: tape.id, at: tape.at } })
  }
  stopRec()
  if (!input) {
    const deviceId = JSON.parse(localStorage.getItem('sc1:listenInput') ?? '""')
    // shortcut: both sides of the cable mixed into one, as nothing is listening for the louder one; follow the sides here too if a desk's recordings come out faint
    own = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } })
    input = own; louder = 0
    watch(own)
  }
  const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) ?? ''
  const ctx = new AudioContext(), to = ctx.createMediaStreamDestination()
  to.channelCount = 1
  const sides = [0, 1].map(i => { const g = ctx.createGain(); g.gain.value = i === louder ? 1 : 0; g.connect(to); return g })
  const recorder = new MediaRecorder(to.stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 64_000 }) // Windows makes at least 96 kbit/s of it: about 90 MB for two hours
  const { id, recs } = current(Date.now(), !!own), r = recs.length, at = Date.now()
  let n = 0, problem: string | undefined
  change(id, s => ({ ...s, recs: [...s.recs, { type: recorder.mimeType, secs: 0, pieces: 0, bytes: 0 }] }))
  // Saved every five seconds, so a crash or a power cut loses at most that.
  recorder.ondataavailable = e => {
    if (!e.data.size) return
    const i = n++ // counted now: the write itself comes later
    kv('readwrite', s => s.put(e.data, `rec:${id}:${r}:${i}`)).catch(() => { problem = 'Recording stopped: this computer’s storage is full'; stopRec() })
    change(id, s => ({ ...s, recs: s.recs.map((x, k) => (k === r ? { ...x, pieces: n, secs: ((t.paused ?? Date.now()) - t.at) / 1000, bytes: x.bytes + e.data.size } : x)) }))
  }
  recorder.onstop = () => {
    if (own) { own.getTracks().forEach(t => t.stop()); if (input === own) input = undefined; own = undefined }
    ctx.close().catch(() => {})
    if (state.rec?.id === id) set({ rec: undefined })
    if (!t.paused) { change(id, s => ({ ...s, last: Date.now() })); onEnd(problem) }
    save()
  }
  const t: NonNullable<typeof tape> = { ctx, to, sides, recorder, id, at, done: () => onEnd() }
  tape = t
  feed(input)
  recorder.start(5000)
  set({ rec: { id, at } })
}
/** `pause`: the Stop button while the AI listens. Pressing Record again carries on in the same recording. */
export function stopRec(pause = false) {
  const t = tape
  if (pause && t && !own) {
    if (t.paused) return
    t.paused = Date.now()
    t.recorder.requestData(); t.recorder.pause()
    change(t.id, s => ({ ...s, last: Date.now() })); set({ rec: undefined })
    return t.done()
  }
  tape = undefined
  if (t && t.recorder.state !== 'inactive') t.recorder.stop()
}
const pieces = async (id: string, r: number, n: number) => (await Promise.all(Array.from({ length: n }, (_, i) => kv<Blob | undefined>('readonly', s => s.get(`rec:${id}:${r}:${i}`))))).filter(b => !!b)
/** The recording as one file. */
export async function recording(s: Sermon, r: number) {
  const { type, pieces: n } = s.recs[r]
  return { blob: new Blob(await pieces(s.id, r, n), { type }), ext: type.includes('mp4') ? 'm4a' : 'webm' }
}
/** Plays a quiet recording at a normal speaking level: turned up (10 times at most) by how loud the voice in it is, with a limiter so nothing distorts. */
export function turnUp(a: HTMLAudioElement) {
  const ctx = new AudioContext(), src = ctx.createMediaElementSource(a), up = ctx.createGain(), cap = ctx.createDynamicsCompressor(), ear = ctx.createAnalyser(), buf = new Float32Array(2048)
  cap.threshold.value = -10; cap.knee.value = 6; cap.ratio.value = 20; cap.attack.value = 0.002; cap.release.value = 0.2
  src.connect(ear); src.connect(up).connect(cap).connect(ctx.destination)
  let voice = 0
  const timer = setInterval(() => {
    ear.getFloatTimeDomainData(buf)
    const rms = Math.sqrt(buf.reduce((n, x) => n + x * x, 0) / buf.length)
    if (rms < 0.003 || rms < voice * 0.25) return // a pause: the room's noise isn't turned up any further
    voice = voice ? voice + (rms - voice) * (rms > voice ? 0.3 : 0.04) : rms // louder speech counts at once, quieter only slowly
    up.gain.setTargetAtTime(Math.min(10, Math.max(1, 0.2 / voice)), ctx.currentTime, 0.08)
  }, 50)
  return { ctx, close: () => { clearInterval(timer); ctx.close().catch(() => {}) } }
}
/** Deletes it for good; the answer puts it back, for Undo. */
export async function remove(s: Sermon) {
  if (tape?.id === s.id) stopRec()
  set({ all: state.all.filter(x => x.id !== s.id) })
  const sound = await Promise.all(s.recs.map((x, r) => pieces(s.id, r, x.pieces)))
  await kv('readwrite', st => st.delete(`sermon:${s.id}`))
  await kv('readwrite', st => st.delete(keys(`rec:${s.id}:`)))
  return async () => {
    for (const [r, list] of sound.entries()) for (const [i, b] of list.entries()) await kv('readwrite', st => st.put(b, `rec:${s.id}:${r}:${i}`))
    set({ all: [...state.all, s].sort((a, b) => b.at - a.at) })
    change(s.id, x => x)
  }
}
