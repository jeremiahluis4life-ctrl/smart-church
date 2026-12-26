// The quick ear: Chrome's own speech engine, which writes a word down about a third of a second after it's said (Gemini takes one to two).
// It acts at once on what is certain: a reference, "next verse", "verse 5". Gemini goes on hearing everything, more carefully, for the rest.
import { findMove, findRefsAt, spokenToDigits, type Move } from './spot.ts'

type Result = { isFinal: boolean; 0: { transcript: string } }
type Recognition = { lang: string; continuous: boolean; interimResults: boolean; onresult: (e: { resultIndex: number; results: ArrayLike<Result> }) => void; onend: () => void; onerror: () => void; start(track?: MediaStreamTrack): void; abort(): void }

/** Listens to this sound and passes the words on as they come. Not in the Windows app or other browsers: there Gemini hears alone. Returns how to stop it, and how to start it afresh when it has gone deaf. */
export function quickEar(track: MediaStreamTrack, onWords: (text: string, final: boolean) => void) {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>, Engine = w.SpeechRecognition ?? w.webkitSpeechRecognition
  // Before version 135 Chrome ignores the sound it's given and opens the computer's own microphone.
  if (!Engine || /Electron/.test(navigator.userAgent) || Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) < 135) return { stop: () => {}, again: () => {} }
  let on = true, fails = 0, retry = 0, ear: Recognition | undefined
  const listen = () => {
    if (!on || track.readyState !== 'live') return
    const e = (ear = new Engine())
    e.lang = 'en-NG'; e.continuous = true; e.interimResults = true
    e.onresult = ({ resultIndex, results }) => {
      fails = 0
      let going = ''
      for (let i = resultIndex; i < results.length; i++) if (results[i].isFinal) onWords(results[i][0].transcript.trim(), true); else going += results[i][0].transcript
      if (on && going.trim()) onWords(going.trim(), false)
    }
    e.onerror = () => { fails++ }
    e.onend = () => { if (on) retry = window.setTimeout(listen, fails ? Math.min(500 * 2 ** fails, 30_000) : 30) } // Chrome ends a session every few minutes, or in silence
    try { e.start(track) } catch { fails++; e.onend() }
  }
  listen()
  return { stop: () => { on = false; clearTimeout(retry); ear?.abort() }, again: () => ear?.abort() } // it ends, and onend starts the next
}

/** "8:2" may still become "8:28", and "20" become "28": only when the chapter has such a verse. */
export const mayGrow = (n: number, verses: number) => n * 10 <= verses || (n >= 20 && n % 10 === 0 && n < verses)

export const MORE = /^[\s,.;!?]*(?:\d|verses?\b|vs?\b|chapter|colon|and\b|to\b|from\b|through|thru|till|until)/i // a verse may still follow
/**
 * The two ears together: Gemini has the book ("…again unto Samuel at Shiloh. Mark"), the quick ear already the numbers ("12 verse 30").
 * Not for a single-digit verse: the quick ear hears "seventeen" as 7 too often. `grow`: more of the number may still come.
 */
export function joinEars(gemini: string, quick: string, verses: (chapter: string) => number) {
  const q = /(?:(\d{1,3})[\s,]*)?(?:\bverses?\s+|:)(\d{2,3})((?:\s+[a-z]+)?)$/i.exec(spokenToDigits(quick))
  const g = /^(.*?[a-z])[\s,.]*(?:\bchapter\b)?[\s,]*(\d{1,3})?[\s,:]*(?:\bverses?)?[\s,.]*$/i.exec(spokenToDigits(gemini).replace(/(?:\bchapter|\bverses?|[\s,.:])+$/i, ''))
  const ch = g?.[2] ?? q?.[1]
  if (!q || !g || !ch || (!g[2] && +ch < 10) || (g[2] && q[1] && !g[2].endsWith(q[1]))) return undefined
  const r = findRefsAt(`${g[1]} ${ch}:${q[2]}`).at(-1), n = r ? verses(r.ref.replace(/:.*/, '')) : 0
  if (!r || r.after || !r.ref.endsWith(`:${q[2]}`) || +q[2] > n) return undefined
  return { ref: r.ref, grow: !q[3] && mayGrow(+q[2], n) }
}

/** "Luke 5:7" just after "Luke 5:17", or "8:8" after "8:28": the same words heard worse or cut in two ("seven", "8 | 28"), not a new request. */
export const misheardTeen = (up: string, ref: string) => {
  const a = /^(.+:)(\d+)/.exec(up), b = /^(.+:)(\d+)/.exec(ref)
  return !!a && !!b && a[1] === b[1] && a[2].length > b[2].length && a[2].endsWith(b[2])
}

const same = (w = '') => w.toLowerCase().replace(/[^a-z0-9:]/g, '')

/**
 * Reads growing text and acts once on each request in it. `verses` is how many verses a chapter has ('' for the one on screen).
 * Text that is still changing is acted on when its number can't grow, when the next word shows it's complete, or when it has settled.
 */
export function quickReader(act: (a: { ref: string } | { move: Move }) => void, verses: (chapter: string) => number) {
  let kept: string[] = [], all: string[] = [], used = 0 // words up to `used` have been acted on
  let from = 0, mark = '', stepped = false // the last act: where it began, its last word, and whether it moved on by one
  let timers: number[] = []
  const look = (settled: 0 | 1 | 2, now: string[] = []) => {
    const t = all.slice(used).join(' ')
    if (!t) return false
    const done = (after = '') => { from = used; used = all.length - after.split(/\s+/).filter(Boolean).length; mark = same(all[used - 1]) }
    const found = findRefsAt(t).at(-1)
    if (found) {
      const [chapter, verse] = found.ref.split(':'), next = /^[\s,.;!?]*[a-z]+/i.test(found.after) && !MORE.test(found.after)
      if (verse ? !(settled || next || !mayGrow(parseInt(verse), verses(chapter))) : MORE.test(found.after) || !(settled === 2 || (next && /^[\s,.;!?]*[a-z]+\s/i.test(found.after)))) return false
      done(found.after); stepped = false
      act({ ref: found.ref })
      return true
    }
    const m = findMove(t.split(' ').slice(-12).join(' '))
    if (m && 'step' in m && /\b(?:next|previous|following) (?:verse|slide)s?\b/i.test(t)) { done(); stepped = true; act({ move: m }); return true }
    // "…13 verse 4" with a book it couldn't make out isn't about the passage that's up: Gemini hears the book better.
    if (m && 'verse' in m && /\bverses?\s+\S+$/i.test(t) && !/\d[\s,]*verses?\s+\d+$/i.test(spokenToDigits(t)) && (settled || !mayGrow(m.verse, verses('')))) { done(); stepped = false; act({ move: m }); return true }
    // A bare word ("next", "go back") or a chapter alone counts only as a finished sentence: "next Sunday…", "chapter 3 of my life".
    const whole = now.length ? findMove(now.join(' ')) : undefined
    if (whole && !(all.length - used < now.length)) { done(); stepped = 'step' in whole || 'chapterStep' in whole; act({ move: whole }); return true }
    return false
  }
  /** Returns whether these words were acted on. */
  return (text: string, final: boolean) => {
    const words = text.split(/\s+/).filter(Boolean), was = all.join(' ')
    all = [...kept, ...words]
    // The words acted on were heard better since ("8:2" is now "8:28"): read again. Never a "next verse", it would move twice.
    if (used > kept.length && (used > all.length || same(all[used - 1]) !== mark)) used = stepped ? Math.min(used, all.length) : Math.max(kept.length, from)
    if (!final && all.join(' ') === was) return false
    timers.forEach(clearTimeout); timers = []
    const did = look(final ? 2 : 0, final ? words : undefined)
    if (final) { const drop = Math.max(0, all.length - 6); kept = all.slice(drop); used = Math.max(0, used - drop); from = 0; mark = ''; all = kept }
    else if (!did) timers = [setTimeout(() => look(1), 260), setTimeout(() => look(2), 500)] as unknown as number[]
    return did
  }
}
